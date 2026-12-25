import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readCantons } from '../server/inamhiAlerts.ts';
import { createRainSource, forecastUrl, parseForecast } from '../server/rainForecast.ts';
import { CITIES } from '../src/data/ecuadorCities.ts';
import { RAIN_CUTS, rainLevel } from '../src/data/rainLevels.ts';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';
import { fecha, respuesta } from './fixtures/lluvia.mjs';
import { jsonFetch, startTestServer } from './helpers.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cantones = readCantons(path.join(ROOT, 'public/geo/cantones.geojson'));
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
/** 25 de diciembre de 2026 a las 10:00 en Ecuador. */
const AHORA = Date.parse('2026-12-25T10:00:00-05:00');
const espera = () => new Promise((r) => setTimeout(r, 20));

/** Fuente con reloj y red de mentira. `contesta` se puede cambiar a mitad de la prueba. */
function montar(inicio = AHORA) {
  const m = {
    ahora: inicio,
    pedidos: [] as { url: string; init: RequestInit }[],
    contesta: (url: string): Response | Promise<Response> => Response.json(respuesta(url, m.ahora, () => [12.4, 60, 0])),
    load: undefined as unknown as ReturnType<typeof createRainSource>,
  };
  m.load = createRainSource({
    cantons: () => cantones,
    now: () => m.ahora,
    fetch: async (url, init) => { m.pedidos.push({ url, init }); return m.contesta(url); },
  });
  return m;
}

describe('niveles de la tabla del INAMHI', () => {
  it('cada provincia tiene sus cortes', () => {
    assert.deepEqual(Object.keys(RAIN_CUTS).sort(), [...ECUADOR_PROVINCES].sort());
  });

  it('cambia de nivel justo en el corte de cada región', () => {
    const casos: [string, number, string | null][] = [
      ['Manabí', 9, null], ['Manabí', 10, 'medio'], ['Manabí', 18, 'medio'], ['Manabí', 19, 'alto'], ['Manabí', 41, 'alto'], ['Manabí', 42, 'muy_alto'],
      ['Galápagos', 19, 'alto'], ['Santo Domingo de los Tsáchilas', 9, null],
      ['Loja', 7, null], ['Loja', 8, 'medio'], ['Loja', 11, 'medio'], ['Loja', 12, 'alto'], ['Loja', 27, 'alto'], ['Loja', 28, 'muy_alto'],
      ['Napo', 21, null], ['Napo', 22, 'medio'], ['Napo', 31, 'medio'], ['Napo', 32, 'alto'], ['Napo', 54, 'alto'], ['Napo', 55, 'muy_alto'],
    ];
    for (const [provincia, mm, nivel] of casos) assert.equal(rainLevel(provincia, mm), nivel, `${provincia} ${mm}`);
  });

  it('redondea los decimales y nunca pasa de «muy alto»', () => {
    assert.equal(rainLevel('Manabí', 18.4), 'medio');
    assert.equal(rainLevel('Manabí', 18.5), 'alto');
    assert.equal(rainLevel('Manabí', 300), 'muy_alto');
  });
});

describe('lectura de la respuesta', () => {
  const leer = (cambio: (body: any[]) => unknown = (b) => b) =>
    parseForecast(cambio(respuesta(forecastUrl(cantones), AHORA, (i: number) => [i, 0, 0])), cantones);

  it('pide los 222 cantones de una vez, con la hora de Ecuador', () => {
    const url = new URL(forecastUrl(cantones));
    assert.equal(url.origin, 'https://api.open-meteo.com');
    assert.equal(url.searchParams.get('latitude')!.split(',').length, 222);
    assert.equal(url.searchParams.get('longitude')!.split(',').length, 222);
    assert.equal(url.searchParams.get('timezone'), 'America/Guayaquil');
    assert.equal(url.searchParams.get('models'), 'ecmwf_ifs025');
  });

  it('une cada valor con su cantón por el orden', () => {
    const [hoy] = leer();
    assert.equal(hoy.cantons.length, 222);
    hoy.cantons.forEach((c, i) => assert.deepEqual([c.province, c.canton, c.mm], [cantones[i].province, cantones[i].name, i]));
  });

  it('los nombres salen con mayúsculas y tildes', () => {
    const conocidos = new Set(CITIES.map((c) => c.canton));
    const otros = cantones.map((c) => c.name).filter((n) => !conocidos.has(n));
    assert.deepEqual(otros.sort(), [
      'Alfredo Baquerizo Moreno (Juján)', 'Baños de Agua Santa', 'San Jacinto de Yaguachi', 'San Miguel de los Bancos',
      'San Pedro de Pelileo', 'Santiago', 'Santiago de Píllaro',
    ]);
  });

  it('con un cantón, un día o un valor de menos no se lee nada', () => {
    assert.throws(() => leer((b) => b.slice(1)));
    assert.throws(() => leer((b) => b[0]));
    assert.throws(() => leer(() => ({ error: true })));
    for (const malo of [null, -1, 5000, '3']) {
      assert.throws(() => leer((b) => { b[40].daily.precipitation_sum[1] = malo; return b; }), `${malo}`);
    }
    assert.throws(() => leer((b) => { b[40].daily.time = b[40].daily.time.slice(1); return b; }));
    assert.throws(() => leer((b) => { b[40].daily_units.precipitation_sum = 'inch'; return b; }));
  });
});

describe('fuente guardada', { timeout: 60000 }, () => {
  it('muchas visitas a la vez hacen un solo pedido, y no hay otro en tres horas', async () => {
    const m = montar();
    const [a, ...otras] = await Promise.all(Array.from({ length: 20 }, () => m.load()));
    for (const b of otras) assert.deepEqual(b, a);
    assert.deepEqual(a.days.map((d) => d.date), ['2026-12-25', '2026-12-26']);
    assert.deepEqual(a.days.map((d) => d.cantons.find((c) => c.canton === 'Chone')), [
      { province: 'Manabí', canton: 'Chone', mm: 12, level: 'medio' }, { province: 'Manabí', canton: 'Chone', mm: 60, level: 'muy_alto' },
    ]);
    m.ahora += 3 * HORA - MINUTO;
    await m.load();
    assert.equal(m.pedidos.length, 1);
    m.ahora += 2 * MINUTO;
    // Se responde con lo guardado mientras se renueva por detrás
    assert.equal((await m.load()).fetched_at, a.fetched_at);
    await espera();
    assert.equal(m.pedidos.length, 2);
    assert.notEqual((await m.load()).fetched_at, a.fetched_at);
  });

  it('no sigue redirecciones, corta por tiempo y no se identifica con datos de nadie', async () => {
    const m = montar();
    await m.load();
    const { init } = m.pedidos[0];
    assert.equal(init.redirect, 'manual');
    assert.ok(init.signal);
    assert.doesNotMatch(JSON.stringify(init.headers), /@/);
  });

  it('si falla no devuelve nada, y espera 15 minutos para volver a pedir', async () => {
    const fallos: (() => Response | Promise<Response>)[] = [
      () => new Response('', { status: 503 }),
      () => new Response(null, { status: 302, headers: { Location: 'https://example.com/' } }),
      () => Promise.reject(new Error('sin red')),
      () => new Response('<html>'),
      () => new Response(`[${' '.repeat(600 * 1024)}]`),
      () => Response.json(respuesta(forecastUrl(cantones), AHORA - 48 * HORA)),
    ];
    for (const fallo of fallos) {
      const m = montar();
      const bueno = m.contesta;
      m.contesta = fallo;
      const vacio = await m.load();
      assert.deepEqual([vacio.fetched_at, vacio.valid_until, vacio.days], [null, null, []]);
      m.contesta = bueno;
      m.ahora += 14 * MINUTO;
      assert.equal((await m.load()).days.length, 0);
      assert.equal(m.pedidos.length, 1);
      m.ahora += 2 * MINUTO;
      assert.equal((await m.load()).days.length, 2);
    }
  });

  it('un dato que no se pudo renovar deja de salir a las cuatro horas', async () => {
    const m = montar();
    assert.equal((await m.load()).valid_until, new Date(AHORA + 4 * HORA).toISOString());
    m.contesta = () => new Response('', { status: 500 });
    m.ahora += 3.5 * HORA;
    assert.equal((await m.load()).days.length, 2);
    await espera();
    m.ahora += 0.6 * HORA;
    assert.equal((await m.load()).days.length, 0);
  });

  it('a medianoche de Ecuador «hoy» pasa a ser el día siguiente, sin otro pedido', async () => {
    const m = montar(Date.parse('2026-12-25T23:30:00-05:00'));
    const antes = await m.load();
    // En UTC ya es 26: la fecha tiene que ser la de Ecuador
    assert.deepEqual(antes.days.map((d) => d.date), ['2026-12-25', '2026-12-26']);
    assert.equal(antes.valid_until, '2026-12-26T05:00:00.000Z');
    m.ahora += 40 * MINUTO;
    const despues = await m.load();
    assert.deepEqual(despues.days.map((d) => d.date), ['2026-12-26', '2026-12-27']);
    assert.deepEqual(despues.days[0], antes.days[1]);
    assert.equal(m.pedidos.length, 1);
  });

  it('la ruta pública entrega hoy y mañana', async () => {
    const server = await startTestServer({
      LLUVIA_DE_PRUEBA: '1',
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, 'tests/fixtures/lluvia.mjs')).href}`,
    });
    try {
      const { res, body } = await jsonFetch(`${server.baseUrl}/api/public/rain-forecast`);
      assert.equal(res.status, 200);
      const days = body.days as any[];
      assert.equal(days.length, 2);
      assert.ok([fecha(Date.now()), fecha(Date.now(), -1)].includes(days[0].date));
      assert.equal(days[0].cantons.length, 222);
      assert.equal(body.license, 'CC BY 4.0');
    } finally {
      await server.stop();
    }
  });
});
