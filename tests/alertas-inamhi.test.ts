import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createInamhiSource, currentNotices, parseCap, readCantons, type CapAlert, type CantonGeometry } from '../server/inamhiAlerts.ts';
import { cap, cuadro, FEED, red, rss, url } from './fixtures/inamhi.mjs';
import { jsonFetch, startTestServer } from './helpers.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const cantones = readCantons(path.join(ROOT, 'public/geo/cantones.geojson'));
const ANTES = Date.parse('2099-01-02T00:00:00Z');
const leer = (...avisos: object[]) => avisos.map((a, i) => parseCap(cap(a), url(i))!) as CapAlert[];
type Point = [number, number];
type BBox = [number, number, number, number];
const syntheticRing = (...points: Point[]) => points;
const syntheticAlert = (polygons: Point[][]): CapAlert => ({
  id: 'synthetic-geometry', url: 'synthetic:geometry', type: 'Alert', references: [],
  sent: '2099-01-01T00:00:00.000Z', severity: 'Severe', starts: '2099-01-01T00:00:00.000Z',
  expires: '2099-01-03T00:00:00.000Z', headline: 'Synthetic geometry', description: 'Synthetic geometry',
  instruction: 'Synthetic geometry', areas: [{ name: 'Synthetic', polygons }],
 });

it('reutiliza la caché aunque convivan alertas históricas vencidas', () => {
  const active = leer({ id: 'cache-active', expires: '2099-01-03T00:00:00.000Z' })[0];
  const expired = leer({ id: 'cache-expired', expires: '2099-01-01T00:00:00.000Z' })[0];
  const now = Date.parse('2099-01-02T00:00:00.000Z');
  const first = currentNotices([expired, active], cantones, now);
  const second = currentNotices([expired, active], cantones, now);
  assert.strictEqual(second, first);
});

it('reutiliza la caché aunque una cancelación antigua acompañe a un aviso vigente', () => {
  const active = leer({ id: 'cache-cancel-active', expires: '2099-01-03T00:00:00.000Z' })[0];
  const cancelled = leer({ id: 'cache-cancel-old', type: 'Cancel', refs: ['cache-cancel-old'], expires: '2099-01-01T00:00:00.000Z' })[0];
  const now = Date.parse('2099-01-02T00:00:00.000Z');
  const first = currentNotices([cancelled, active], cantones, now);
  const second = currentNotices([cancelled, active], cantones, now);
  assert.strictEqual(second, first);
});

it('recalcula si el reloj retrocede después de observar una alerta vencida', () => {
  const alert = leer({ id: 'cache-clock', expires: '2099-01-03T00:00:00.000Z' })[0];
  const afterExpiry = Date.parse('2099-01-04T00:00:00.000Z');
  const beforeExpiry = Date.parse('2099-01-02T00:00:00.000Z');
  assert.deepEqual(currentNotices([alert], cantones, afterExpiry), []);
  assert.equal(currentNotices([alert], cantones, beforeExpiry).length, 1);
});

it('aísla un anillo CAP inválido y no cachea una evaluación incompleta', () => {
  const base = leer({ id: 'mixed-invalid' })[0];
  const valid = base.areas[0].polygons[0];
  const mixed = {
    ...base,
    areas: [{ ...base.areas[0], polygons: [valid, [[-1, -80], [-1, -79], [-1, -80]] as Array<[number, number]>] }],
  };
  const first = currentNotices([mixed], cantones, ANTES);
  const second = currentNotices([mixed], cantones, ANTES);
  assert.deepEqual(first[0]?.provinces, ['Guayas', 'Manabí']);
  assert.notStrictEqual(second, first);
});
const syntheticGeometry = (...polygons: Array<{ outer: Point[]; holes?: Point[][] }>): CantonGeometry => {
  const converted = polygons.map(({ outer, holes = [] }) => {
    const toGeo = (ring: Point[]) => ring.map(([lat, lng]) => [lng, lat] as Point);
    const geoOuter = toGeo(outer);
    const bbox = geoOuter.reduce((box: BBox, [lng, lat]) => [
      Math.min(box[0], lng), Math.min(box[1], lat), Math.max(box[2], lng), Math.max(box[3], lat),
    ], [Infinity, Infinity, -Infinity, -Infinity] as BBox) as BBox;
    return {
      outer: geoOuter,
      holes: holes.map(toGeo),
      bbox,
    };
  });
  const bbox = converted.reduce((box: BBox, polygon) => [
    Math.min(box[0], polygon.bbox[0]), Math.min(box[1], polygon.bbox[1]),
    Math.max(box[2], polygon.bbox[2]), Math.max(box[3], polygon.bbox[3]),
  ], [Infinity, Infinity, -Infinity, -Infinity] as BBox) as BBox;
  return {
    province: 'Manabí',
    polygons: converted,
    bbox,
  };
};
const syntheticProvinces = (polygons: Point[][], canton: CantonGeometry) => currentNotices(
  [syntheticAlert(polygons)], [canton], ANTES,
)[0]?.provinces ?? [];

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
    assert.deepEqual(aviso.provinces, ['Guayas', 'Manabí']);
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

describe('intersección geométrica de zonas sintéticas', () => {
  it('incluye una provincia cuando la alerta solo intersecta una parte del polígono', () => {
    const alerta = [syntheticRing([0, 0], [0, 2], [2, 2], [2, 0], [0, 0])];
    assert.deepEqual(syntheticProvinces(alerta, syntheticGeometry({ outer: syntheticRing([0, 0], [0, 10], [10, 10], [10, 0], [0, 0]) })), ['Manabí']);
  });

  it('incluye un polígono completamente contenido en la alerta', () => {
    const alerta = [syntheticRing([0, 0], [0, 10], [10, 10], [10, 0], [0, 0])];
    assert.deepEqual(syntheticProvinces(alerta, syntheticGeometry({ outer: syntheticRing([0, 0], [0, 10], [10, 10], [10, 0], [0, 0]) })), ['Manabí']);
  });

  it('considera todas las componentes de un multipolígono', () => {
    const alerta = [
      syntheticRing([0, 0], [0, 1], [1, 1], [1, 0], [0, 0]),
      syntheticRing([8, 8], [8, 10], [10, 10], [10, 8], [8, 8]),
    ];
    assert.deepEqual(syntheticProvinces(alerta, syntheticGeometry(
      { outer: syntheticRing([0, 0], [0, 2], [2, 2], [2, 0], [0, 0]) },
      { outer: syntheticRing([8, 8], [8, 10], [10, 10], [10, 8], [8, 8]) },
    )), ['Manabí']);
  });

  it('detecta una intersección con una geometría cóncava', () => {
    const alerta = [syntheticRing(
      [0, 0], [0, 10], [4, 10], [4, 4], [10, 4], [10, 0], [0, 0],
    )];
    assert.deepEqual(syntheticProvinces(alerta, syntheticGeometry({
      outer: syntheticRing([0, 0], [0, 10], [4, 10], [4, 4], [10, 4], [10, 0], [0, 0]),
    })), ['Manabí']);
  });

  it('no trata un hueco interior como área de alerta', () => {
    const exterior = syntheticRing([0, 0], [0, 10], [10, 10], [10, 0], [0, 0]);
    const hueco = syntheticRing([3, 3], [3, 7], [7, 7], [7, 3], [3, 3]);
    assert.deepEqual(syntheticProvinces([hueco], syntheticGeometry({
      outer: syntheticRing([0, 0], [0, 10], [10, 10], [10, 0], [0, 0]),
      holes: [syntheticRing([3, 3], [3, 7], [7, 7], [7, 3], [3, 3])],
    })), []);
  });

  it('considera el contacto con el borde como intersección', () => {
    const alerta = [syntheticRing([0, 2], [0, 4], [2, 4], [2, 2], [0, 2])];
    assert.deepEqual(syntheticProvinces(alerta, syntheticGeometry({
      outer: syntheticRing([0, 0], [0, 2], [2, 2], [2, 0], [0, 0]),
    })), []);
  });
});

describe('lectura del canal', { timeout: 60000 }, () => {
  it('pide cada archivo una vez, espera 10 minutos y no sigue enlaces a otro lugar', async () => {
    let ahora = ANTES;
    const pedidos: string[] = [];
    const archivos = { [FEED]: rss([url(1), 'https://example.com/2026.xml', `${url(1)}?x=1`]), [url(1)]: cap() };
    const load = createInamhiSource({ fetch: red(archivos, pedidos), now: () => ahora });
    const [a, b] = await Promise.all([load(), load()]);
    assert.equal(a.notices.length, 1);
    assert.deepEqual(b, a);
    ahora += 9 * 60_000;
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
    ahora += 11 * 60_000;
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
      assert.deepEqual(aviso.provinces, ['Guayas', 'Manabí']);
      assert.doesNotMatch(JSON.stringify(body), /@/);
    } finally {
      await server.stop();
    }
  });
});

it('benchmarka la intersección real y la caché acotada', () => {
  const alerts: CapAlert[] = Array.from({ length: 40 }, (_, index) => {
    const lat = -4 + (index % 8) * 0.8;
    const lng = -81 + Math.floor(index / 8) * 0.8;
    return {
      id: `benchmark-${index}`, url: `synthetic:benchmark-${index}`, type: 'Alert', references: [],
      sent: '2099-01-01T00:00:00.000Z', severity: 'Severe', starts: '2099-01-01T00:00:00.000Z',
      expires: '2099-01-03T00:00:00.000Z', headline: `Benchmark ${index}`, description: 'Synthetic benchmark',
      instruction: 'Synthetic benchmark', areas: [{ name: `Benchmark ${index}`, polygons: [[
        [lat, lng], [lat, lng + 0.6], [lat + 0.6, lng + 0.6], [lat + 0.6, lng], [lat, lng],
      ]] }],
    };
  });
  const now = Date.parse('2099-01-02T00:00:00.000Z');
  const coldStarted = performance.now();
  const cold = currentNotices(alerts, cantones, now);
  const coldMs = performance.now() - coldStarted;
  const repeatedStarted = performance.now();
  for (let i = 0; i < 100; i++) currentNotices(alerts, cantones, now);
  const repeatedMs = performance.now() - repeatedStarted;
  assert.ok(cold.length > 0);
  const changedPolygon = [[-1, -82], [-1, -81.8], [-0.8, -81.8], [-0.8, -82], [-1, -82]] as Array<[number, number]>;
  const changedAlert = {
    ...alerts[0],
    areas: [{ ...alerts[0].areas[0], polygons: [changedPolygon] }],
  };
  assert.notStrictEqual(currentNotices([changedAlert, ...alerts.slice(1)], cantones, now), cold);
  assert.notStrictEqual(currentNotices(alerts, cantones.slice(1), now), cold);
  assert.deepEqual(currentNotices(alerts, cantones, Date.parse('2099-01-04T00:00:00.000Z')), []);
  for (let i = 0; i < 40; i++) currentNotices([{ ...alerts[0], id: `cache-${i}` }], cantones, now);
  assert.notStrictEqual(currentNotices(alerts, cantones, now), cold, 'la caché no debe superar 32 entradas');
  const jsonKeyBytes = Buffer.byteLength(JSON.stringify([cantones, alerts]));
  const cacheKeyChars = createHash('sha256').update(JSON.stringify(cantones)).digest('hex').length
    + 1 + createHash('sha256').update(JSON.stringify(alerts)).digest('hex').length;
  console.log(JSON.stringify({ cantons: cantones.length, alerts: alerts.length, cold_ms: Number(coldMs.toFixed(2)), repeated_100_ms: Number(repeatedMs.toFixed(2)), repeated_average_ms: Number((repeatedMs / 100).toFixed(3)), json_key_bytes: jsonKeyBytes, cache_key_chars: cacheKeyChars }));
});
