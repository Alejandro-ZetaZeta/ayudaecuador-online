import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { EL_NINO_2026_RECORDS } from '../server/elNino2026Seed.ts';
import { PROVINCES, readBoundaries, readZone } from '../src/public/boundaries.ts';
import { jsonFetch, startTestServer } from './helpers.ts';

/** Estado de cada registro y el cantón donde ocurre, según El Universo del 25 de diciembre a las 14:09. */
const ESPERADO: Record<string, [estado: string, canton: string]> = {
  'v-60': ['cerrada_total', '0801'],
  'v-61': ['cerrada_total', '0801'],
  'v-62': ['vigente', '0804'],
};
const registros = new Map(EL_NINO_2026_RECORDS.map((r) => [r.id, r]));
const mapa = path.resolve(import.meta.dirname, '../public/geo/parroquias', `${PROVINCES.Esmeraldas.code}.geojson`);
const { parishes } = readBoundaries(JSON.parse(fs.readFileSync(mapa, 'utf8')).features);

describe('cierres de Esmeraldas, tarde del 25 de diciembre', { timeout: 60000 }, () => {
  it('salen en público con su estado, su fuente y sin punto', async () => {
    const server = await startTestServer();
    try {
      const { body } = await jsonFetch(`${server.baseUrl}/api/v1/intake?curation_state=aprobado`);
      const publicos = new Map((body.items as any[]).map((i) => [i.id, i]));
      for (const [id, [estado]] of Object.entries(ESPERADO)) {
        const item = publicos.get(`in_seed_${id}`);
        assert.equal(item?.operational_status, estado, id);
        assert.equal(item.latitude, null, id);
        assert.equal(registros.get(id)!.source_name, 'El Universo', id);
        assert.match(registros.get(id)!.published_at, /^2026-12-25T14:09/, id);
      }
    } finally {
      await server.stop();
    }
  });

  it('el mapa pinta el cantón del reporte, y en Quinindé solo la parroquia Cube', () => {
    for (const [id, [, canton]] of Object.entries(ESPERADO)) {
      const r = registros.get(id)!;
      assert.equal(r.dpa_canton, canton, id);
      const zona = readZone({ provinces: [r.province], text: r.city }, [{ province: r.province, parishes }]);
      assert.equal(zona.whole, false, `${id}: «${r.city}» pinta toda la provincia`);
      const pintadas = zona.areas.flatMap((a) => a.parishes);
      assert.ok(pintadas.length > 0 && pintadas.every((p) => p.properties.dpa_canton === canton), id);
      if (r.dpa_parroquia) assert.deepEqual(pintadas.map((p) => p.properties.dpa_parroquia), [r.dpa_parroquia], id);
    }
  });
});
