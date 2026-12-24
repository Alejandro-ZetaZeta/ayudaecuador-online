import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createInamhiSource, currentNotices, parseCap, readCantons, type CapAlert } from '../server/inamhiAlerts.ts';
import { cap, cuadro, FEED, red, rss, url } from './fixtures/inamhi.mjs';
import { jsonFetch, startTestServer } from './helpers.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const cantones = readCantons(path.join(ROOT, 'public/geo/cantones.geojson'));
const ANTES = Date.parse('2099-01-02T00:00:00Z');
const leer = (...avisos: object[]) => avisos.map((a, i) => parseCap(cap(a), url(i))!) as CapAlert[];

describe('lectura de una alerta CAP', () => {
  it('toma la zona, las fechas y el texto, sin correos', () => {
    const [a] = leer({});
    assert.equal(a.expires, '2099-01-03T21:00:00.000Z');
    assert.equal(a.description, '• Lluvias fuertes & viento.');
    assert.equal(a.areas[0].polygons[0].length, 5);
    assert.doesNotMatch(JSON.stringify(a), /@/);
  });

  it('descarta pruebas, severidades desconocidas, fechas ilegibles y zonas fuera del país', () => {
    for (const malo of [{ status: 'Test' }, { status: 'Exercise' }, { severity: 'Unknown' }, { expires: 'mañana' }, { polygon: cuadro(40, -3) }, { polygon: '-1,-80 x,y -1,-79 -1,-80' }, { polygon: '' }]) {
      assert.equal(parseCap(cap(malo), url(1)), null, JSON.stringify(malo));
    }
  });
});

describe('avisos vigentes', () => {
  it('junta las alertas de un mismo aviso y deja la severidad mayor de cada zona', () => {
    const avisos = currentNotices(leer({ id: 'a', severity: 'Severe' }, { id: 'b', severity: 'Extreme' }, { id: 'c', severity: 'Moderate', area: 'Sierra', polygon: cuadro(-0.5, -78.8) }), cantones, ANTES);
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].title, 'Lluvias y tormentas');
    assert.equal(avisos[0].severity, 'Extreme');
    assert.deepEqual(avisos[0].zones.map((z) => [z.name, z.severity]), [['Sierra', 'Moderate'], ['Litoral', 'Extreme']]);
  });

  it('las provincias salen de la zona, no del texto', () => {
    const [aviso] = currentNotices(leer({ text: 'Lluvias en Loja y Carchi.' }), cantones, ANTES);
    assert.deepEqual(aviso.provinces, ['Manabí']);
  });

  it('se quita al vencer, al cancelarse y al ser reemplazado', () => {
    assert.equal(currentNotices(leer({}), cantones, Date.parse('2099-01-03T21:00:00Z')).length, 0);
    const refs = 'alguien@example.com,a,2099-01-01T10:00:00-05:00';
    assert.equal(currentNotices(leer({ id: 'a' }, { id: 'b', type: 'Cancel', refs }), cantones, ANTES).length, 0);
    const [nuevo, ...otros] = currentNotices(leer({ id: 'a' }, { id: 'b', type: 'Update', refs, severity: 'Moderate' }), cantones, ANTES);
    assert.equal(otros.length, 0);
    assert.equal(nuevo.severity, 'Moderate');
  });
});

describe('lectura del canal', { timeout: 60000 }, () => {
  it('pide cada archivo una vez, espera 30 minutos y no sigue enlaces a otro lugar', async () => {
    let ahora = ANTES;
    const pedidos: string[] = [];
    const archivos = { [FEED]: rss([url(1), 'https://example.com/2026.xml', `${url(1)}?x=1`]), [url(1)]: cap() };
    const load = createInamhiSource({ fetch: red(archivos, pedidos), now: () => ahora });
    const [a, b] = await Promise.all([load(), load()]);
    assert.equal(a.notices.length, 1);
    assert.deepEqual(b, a);
    ahora += 29 * 60_000;
    await load();
    assert.deepEqual(pedidos, [FEED, url(1)]);
    ahora += 2 * 60_000;
    await load();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(pedidos, [FEED, url(1), FEED]);
  });

  it('si el canal falla conserva lo último, y aun así lo quita al vencer', async () => {
    let ahora = ANTES;
    const archivos: Record<string, string> = { [FEED]: rss([url(1)]), [url(1)]: cap() };
    const load = createInamhiSource({ fetch: red(archivos), now: () => ahora });
    const leido = (await load()).checked_at;
    delete archivos[FEED];
    ahora += 31 * 60_000;
    await load();
    await new Promise((r) => setTimeout(r, 20));
    const despues = await load();
    assert.equal(despues.notices.length, 1);
    assert.equal(despues.checked_at, leido);
    ahora = Date.parse('2099-01-04T00:00:00Z');
    assert.equal((await load()).notices.length, 0);
  });

  it('sin conexión desde el inicio responde vacío, y una respuesta enorme no se lee', async () => {
    for (const archivos of [{}, { [FEED]: `<rss>${'x'.repeat(600 * 1024)}` }]) {
      const vacio = await createInamhiSource({ fetch: red(archivos), now: () => ANTES })();
      assert.deepEqual([vacio.checked_at, vacio.notices], [null, []]);
    }
  });

  it('la ruta pública entrega el aviso con su zona', async () => {
    const server = await startTestServer({
      INAMHI_DE_PRUEBA: '1',
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, 'tests/fixtures/inamhi.mjs')).href}`,
    });
    try {
      const { res, body } = await jsonFetch(`${server.baseUrl}/api/public/inamhi`);
      assert.equal(res.status, 200);
      const [aviso] = body.notices as any[];
      assert.equal(aviso.zones[0].name, 'Litoral');
      assert.deepEqual(aviso.provinces, ['Manabí']);
      assert.doesNotMatch(JSON.stringify(body), /@/);
    } finally {
      await server.stop();
    }
  });
});
