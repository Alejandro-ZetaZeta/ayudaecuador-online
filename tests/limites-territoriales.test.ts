import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { CITIES } from '../src/data/ecuadorCities.ts';

type Ring = [number, number][];
type Geometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
interface Feature { type: 'Feature'; properties: Record<string, string | null>; geometry: Geometry }
interface Collection { type: 'FeatureCollection'; features: Feature[]; [meta: string]: unknown }
interface Indice { provincias: { dpa_provincia: string; provincia: string; archivo: string; parroquias: number; caja: number[] }[] }

const GEO = path.resolve(import.meta.dirname, '..', 'public', 'geo');
const leer = <T>(archivo: string): T => JSON.parse(fs.readFileSync(path.join(GEO, archivo), 'utf8'));

const cantones = leer<Collection>('cantones.geojson');
const indice = leer<Indice>('parroquias/indice.json');
const archivos = indice.provincias.map((p) => ({ ...p, datos: leer<Collection>(p.archivo) }));
const parroquias = new Map(archivos.flatMap((a) => a.datos.features).map((f) => [f.properties.dpa_parroquia, f]));

const CAMPOS_CANTON = ['dpa_canton', 'canton', 'dpa_provincia', 'provincia'];
const CAMPOS_PARROQUIA = ['dpa_parroquia', 'parroquia', 'tipo', ...CAMPOS_CANTON];
const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function poligonos(g: Geometry): Ring[][] {
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
}

/** Par-impar sobre todos los anillos: un punto en un hueco queda fuera. */
function contiene(g: Geometry, lng: number, lat: number): boolean {
  return poligonos(g).some((anillos) => {
    let dentro = false;
    for (const anillo of anillos) {
      for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
        const [xi, yi] = anillo[i];
        const [xj, yj] = anillo[j];
        if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
      }
    }
    return dentro;
  });
}

/** Distancia en grados al borde más cercano; basta para tolerar un punto que cae en la orilla. */
function distanciaAlBorde(g: Geometry, lng: number, lat: number): number {
  let minima = Infinity;
  for (const anillo of poligonos(g).flat()) {
    for (let i = 1; i < anillo.length; i++) {
      const [ax, ay] = anillo[i - 1];
      const [bx, by] = anillo[i];
      const largo = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = largo ? Math.max(0, Math.min(1, ((lng - ax) * (bx - ax) + (lat - ay) * (by - ay)) / largo)) : 0;
      minima = Math.min(minima, Math.hypot(lng - (ax + t * (bx - ax)), lat - (ay + t * (by - ay))));
    }
  }
  return minima;
}

describe('límites territoriales', () => {
  it('cita la fuente pública, su licencia y quién la procesó en cada archivo', () => {
    for (const datos of [cantones, indice, ...archivos.map((a) => a.datos)] as Record<string, unknown>[]) {
      assert.match(String(datos.fuente), /Ministerio de Gobierno/);
      assert.match(String(datos.url), /^https:\/\/www\.datosabiertos\.gob\.ec\//);
      assert.match(String(datos.licencia), /CC BY/);
      assert.equal(datos.procesado, 'Procesado por Polimétrica');
    }
  });

  it('trae los 222 cantones, una vez cada uno y solo con sus campos de ubicación', () => {
    const codigos = cantones.features.map((f) => f.properties.dpa_canton);
    assert.equal(codigos.length, 222);
    assert.equal(new Set(codigos).size, 222);
    for (const { properties: p, geometry } of cantones.features) {
      assert.deepEqual(Object.keys(p), CAMPOS_CANTON);
      assert.match(p.dpa_canton!, /^\d{4}$/);
      assert.equal(p.dpa_canton!.slice(0, 2), p.dpa_provincia);
      assert.ok(p.canton && p.provincia, p.dpa_canton!);
      assert.ok(['Polygon', 'MultiPolygon'].includes(geometry.type), p.dpa_canton!);
    }
    assert.equal(new Set(cantones.features.map((f) => f.properties.dpa_provincia)).size, 24);
  });

  it('trae las parroquias de las 24 provincias, cada una con su cantón', () => {
    assert.equal(archivos.length, 24);
    assert.equal(parroquias.size, 1049);
    const codigosCanton = new Set(cantones.features.map((f) => f.properties.dpa_canton));
    for (const a of archivos) {
      assert.equal(a.datos.features.length, a.parroquias, a.archivo);
      assert.equal(a.datos.dpa_provincia, a.dpa_provincia, a.archivo);
    }
    for (const { properties: p } of parroquias.values()) {
      assert.deepEqual(Object.keys(p), CAMPOS_PARROQUIA);
      assert.match(p.dpa_parroquia!, /^\d{6}$/);
      assert.ok(['cabecera_cantonal', 'rural', 'zona_en_estudio'].includes(p.tipo!), p.dpa_parroquia!);
      if (p.dpa_canton === null) {
        assert.equal(p.tipo, 'zona_en_estudio', p.dpa_parroquia!);
        continue;
      }
      assert.ok(codigosCanton.has(p.dpa_canton), p.dpa_parroquia!);
      assert.equal(p.dpa_parroquia!.slice(0, 4), p.dpa_canton, p.dpa_parroquia!);
    }
    const cabeceras = [...parroquias.values()].filter((f) => f.properties.tipo === 'cabecera_cantonal');
    assert.equal(cabeceras.length, 222);
  });

  it('guarda cada coordenada dentro de Ecuador y con cinco decimales como máximo', () => {
    for (const f of [...cantones.features, ...parroquias.values()]) {
      for (const anillo of poligonos(f.geometry).flat()) {
        assert.deepEqual(anillo[0], anillo[anillo.length - 1]);
        for (const [lng, lat] of anillo) {
          assert.ok(lng > -92.1 && lng < -75.1 && lat > -5.1 && lat < 1.7, `${lng},${lat}`);
          assert.equal(Math.round(lng * 1e5) / 1e5, lng);
          assert.equal(Math.round(lat * 1e5) / 1e5, lat);
        }
      }
    }
  });

  it('pone cada cabecera cantonal del buscador dentro de su provincia', () => {
    // Algunos puntos del buscador están en la orilla (Manta, 36 m mar adentro): se toleran 0,001° (≈ 110 m).
    const fuera = CITIES.filter((c) => !cantones.features.some((f) =>
      plain(f.properties.provincia!) === plain(c.province) &&
      (contiene(f.geometry, c.lng, c.lat) || distanciaAlBorde(f.geometry, c.lng, c.lat) < 0.001)));
    assert.deepEqual(fuera.map((c) => c.label), []);
  });

  it('pesa poco para un teléfono con mala señal', () => {
    assert.ok(fs.statSync(path.join(GEO, 'cantones.geojson')).size < 1_200_000);
    for (const a of archivos) assert.ok(fs.statSync(path.join(GEO, a.archivo)).size < 250_000, a.archivo);
  });
});
