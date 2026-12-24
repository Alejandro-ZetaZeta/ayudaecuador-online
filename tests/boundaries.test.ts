import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, mock } from 'node:test';
import { locate, placeAt, properName, PROVINCES, readBoundaries, readZone, type Parish } from '../src/public/boundaries.ts';
import { CITIES } from '../src/data/ecuadorCities.ts';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';

const GEO = path.resolve(import.meta.dirname, '..', 'public', 'geo', 'parroquias');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(GEO, file), 'utf8'));
const load = (province: string) => readBoundaries(read(`${PROVINCES[province].code}.geojson`).features);

/** Dos cantones: A con dos parroquias y B con una, en fila. */
const square = (x: number, canton: string, parroquia: string): Parish => ({
  properties: { dpa_parroquia: `${canton}${x}`, parroquia, tipo: 'rural', dpa_canton: canton, canton },
  geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});

describe('límites en el mapa', () => {
  it('conoce el archivo y la caja de cada provincia del filtro', () => {
    assert.deepEqual(Object.keys(PROVINCES).sort(), [...ECUADOR_PROVINCES].sort());
    for (const row of read('indice.json').provincias) {
      const [name] = Object.entries(PROVINCES).find(([, p]) => p.code === row.dpa_provincia)!;
      assert.equal(name.toLocaleUpperCase('es'), row.provincia);
      assert.deepEqual(PROVINCES[name].box, row.caja);
    }
  });

  it('distingue el borde de la provincia, el de los cantones y el de las parroquias', () => {
    const { lines } = readBoundaries([square(0, 'A', 'UNO'), square(1, 'A', 'DOS'), square(2, 'B', 'TRES')]);
    assert.deepEqual(lines.parish, [[[0, 1], [1, 1]]]);
    assert.deepEqual(lines.canton, [[[0, 2], [1, 2]]]);
    // El contorno de 3 × 1 son ocho lados
    assert.equal(lines.province.reduce((n, l) => n + l.length - 1, 0), 8);
  });

  it('dibuja las 24 provincias sin repetir tramos', () => {
    for (const name of ECUADOR_PROVINCES) {
      const { lines, parishes } = load(name);
      const cantons = new Set(parishes.map((p) => p.properties.dpa_canton)).size;
      assert.ok(lines.province.length, name);
      assert.ok(cantons < 2 || name === 'Galápagos' || lines.canton.length, name);
      const seen = new Set<string>();
      for (const line of Object.values(lines).flat()) {
        for (let i = 1; i < line.length; i++) {
          const key = [line[i - 1].join(), line[i].join()].sort().join(' ');
          assert.ok(!seen.has(key), `${name}: ${key}`);
          seen.add(key);
        }
      }
    }
  });

  it('dice en qué cantón y parroquia cae un punto', () => {
    const { parishes } = load('Guayas');
    assert.deepEqual(placeAt(parishes, { lat: -2.19, lng: -79.89 }), { canton: 'Cantón Guayaquil', parish: 'Zona de la cabecera del cantón' });
    assert.equal(placeAt(parishes, { lat: -0.22, lng: -78.51 }), null);
  });

  it('no asigna a nadie la zona en estudio entre Cañar y Chimborazo', () => {
    for (const name of ['Cañar', 'Chimborazo']) assert.ok(load(name).parishes.every((p) => p.properties.dpa_canton), name);
  });

  it('escribe los nombres como se leen', () => {
    assert.equal(properName('SAN JOSÉ DE ANCÓN'), 'San José de Ancón');
    assert.equal(properName('EL PARAÍSO LA 14'), 'El Paraíso la 14');
    assert.equal(properName('ALFREDO BAQUERIZO MORENO (JUJÁN)'), 'Alfredo Baquerizo Moreno (Juján)');
  });

  it('ubica un punto sin saber la provincia y sin enviarlo', async () => {
    const asked: string[] = [];
    let down = true;
    const fake = mock.method(globalThis, 'fetch', async (url: string) => {
      asked.push(url);
      return down ? new Response('', { status: 503 }) : Response.json(read(url.split('/').at(-1)!));
    });
    try {
      // El centro de Manta queda 15 m fuera de la costa simplificada
      const manta = { lat: -0.95, lng: -80.72 };
      await assert.rejects(locate(manta), 'sin el archivo no puede decir que no hay cantón');
      down = false;
      const place = await locate(manta);
      assert.equal(place?.province, 'Manabí');
      assert.equal(place?.canton, 'Cantón Manta');
      // La caja de Guayas se cruza con las vecinas
      assert.equal((await locate({ lat: -2.19, lng: -79.89 }))?.province, 'Guayas');
      const before = asked.length;
      assert.equal(await locate({ lat: -1.5, lng: -85 }), null);
      assert.equal(asked.length, before, 'mar adentro no descarga nada');
      assert.ok(asked.every((url) => /^\/geo\/parroquias\/\d{2}\.geojson$/.test(url)));
      for (const c of CITIES) {
        // El margen no debe cambiar de provincia a ninguna cabecera cantonal
        assert.equal((await locate(c))?.province, c.province, c.label);
      }
    } finally {
      fake.mock.restore();
    }
  });

  it('pinta solo lo que nombra la alerta', () => {
    const zone = (text: string, ...provinces: string[]) => {
      const { areas, whole } = readZone({ provinces, text }, provinces.map((p) => ({ province: p, parishes: load(p).parishes })));
      return [...areas.map((a) => a.name), ...(whole ? ['entera'] : [])];
    };
    assert.deepEqual(zone('Manta (río Burro / río Manta)', 'Manabí'), ['Cantón Manta']);
    assert.deepEqual(zone('Santa Lucía (río Daule)', 'Guayas'), ['Cantón Santa Lucía']);
    assert.deepEqual(zone('Charapotó (Cañitas)', 'Manabí'), ['Parroquia Charapotó']);
    assert.deepEqual(zone('Esmeraldas, Manabí, Santa Elena, El Carmen y Flavio Alfaro', 'Esmeraldas', 'Manabí', 'Santa Elena'),
      ['Esmeraldas', 'Manabí', 'Santa Elena', 'Cantón El Carmen', 'Cantón Flavio Alfaro']);
    assert.deepEqual(zone('Loja', 'Loja'), ['Cantón Loja']);
    assert.deepEqual(zone('Perfil costero y zonas bajas', 'Guayas', 'El Oro'), ['Guayas', 'El Oro', 'entera']);
    // Hay un cantón Bolívar en Carchi y otro en Manabí
    assert.deepEqual(zone('Bolívar y Manta', 'Carchi', 'Manabí'), ['Cantón Manta']);
    assert.deepEqual(zone('', 'Napo'), ['Napo', 'entera']);
  });
});
