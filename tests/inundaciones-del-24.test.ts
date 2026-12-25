import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { alertZone } from '../src/public/alertZone.ts';
import { PROVINCES, readBoundaries, readZone } from '../src/public/boundaries.ts';
import { EL_NINO_2026_RECORDS } from '../server/elNino2026Seed.ts';
import { readReviewed } from '../src/public/data.ts';
import { jsonFetch, startTestServer } from './helpers.ts';

const registro = (id: string) => EL_NINO_2026_RECORDS.find((r) => r.id === id)!;
const GEO = path.resolve(import.meta.dirname, '..', 'public', 'geo', 'parroquias');
const parroquias = (provincia: string) =>
  readBoundaries(JSON.parse(fs.readFileSync(path.join(GEO, `${PROVINCES[provincia].code}.geojson`), 'utf8')).features).parishes;
const ALERTAS = ['v-36', 'v-37', 'v-38'].map(registro);
const SIGUEN_CERRADAS = ['v-05', 'v-15', 'v-17'].map(registro);

describe('inundaciones y vías cerradas del 24 de diciembre', { timeout: 60000 }, () => {
  it('las alertas son del 24, sin punto en el mapa y sin pendientes', () => {
    for (const r of ALERTAS) {
      assert.equal(r.category, 'alerta', r.id);
      assert.equal(r.source_name, 'Polimétrica', r.id);
      assert.match(r.published_at, /^2026-12-24T/, r.id);
      assert.equal(r.needs_verification, false, r.id);
      assert.equal(r.latitude, undefined, r.id);
    }
  });

  it('la zona nombra todos los cantones del reporte y ninguno queda fuera', () => {
    for (const [id, cantones] of [['v-36', 7], ['v-37', 2]] as const) {
      const r = registro(id);
      assert.equal(r.city.split(', ').length, cantones, id);
      const pintado = readZone(alertZone(r.province, r.city)!, [{ province: r.province, parishes: parroquias(r.province) }]);
      assert.equal(pintado.whole, false, id);
      assert.deepEqual(pintado.areas.map((a) => a.name), r.city.split(', ').map((c) => `Cantón ${c}`), id);
      for (const canton of r.city.split(', ')) assert.ok(r.summary.includes(canton), `${id}: ${canton}`);
    }
  });

  it('las tres vías siguen cerradas y lo que decían antes queda en su historial', () => {
    for (const r of SIGUEN_CERRADAS) {
      assert.equal(r.operational_status, 'cerrada_total', r.id);
      assert.match(r.published_at, /^2026-12-24T/, r.id);
      assert.match(r.earlier![0].published_at, /^2026-12-23T/, r.id);
    }
  });

  it('la lista pública entrega los seis registros', async () => {
    const server = await startTestServer();
    try {
      const { body } = await jsonFetch(`${server.baseUrl}/api/v1/intake?curation_state=aprobado`);
      const publicas = new Map((body.items as any[]).map((i) => [i.id, i]));
      for (const r of [...ALERTAS, ...SIGUEN_CERRADAS]) {
        assert.equal(publicas.get(`in_seed_${r.id}`)?.operational_status, r.operational_status, r.id);
      }
    } finally {
      await server.stop();
    }
  });

  it('la página de alertas recibe las que no son una emergencia, sin repetir las que sí', async () => {
    const server = await startTestServer();
    try {
      const { body } = await jsonFetch(`${server.baseUrl}/api/public/reviewed`);
      const ids = (body.items as any[]).filter((i) => i.category === 'alerta').map((i) => i.id);
      for (const r of ALERTAS) assert.ok(ids.includes(`in_seed_${r.id}`), r.id);
      const { body: otras } = await jsonFetch(`${server.baseUrl}/api/v1/emergencies`);
      for (const e of otras.emergencies as any[]) assert.ok(!ids.includes(e.id.replace(/^emg_/, 'in_')), e.id);

      const vistas = new Map(readReviewed(body).alertas.map((i) => [i.id, i]));
      const mareas = vistas.get('in_seed_v-38')!;
      assert.deepEqual(mareas.provinces, []);
      assert.match(mareas.sub, /^Costa y Galápagos\. /);
      assert.match(mareas.text!, /Guayaquil 07:54 y 20:35/);
      assert.deepEqual(vistas.get('in_seed_v-36')!.provinces, ['Guayas']);
      assert.ok(vistas.get('in_seed_v-36')!.zone);
    } finally {
      await server.stop();
    }
  });
});
