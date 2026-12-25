import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { CITIES } from '../src/data/ecuadorCities.ts';
import { EXPOSED_ZONES } from '../src/data/sngrExposedZones.ts';
import { PROVINCES } from '../src/public/boundaries.ts';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';

describe('zonas expuestas a El Niño', () => {
  it('coincide con los totales del documento oficial: 17 provincias, 143 cantones y 491 parroquias', () => {
    const cantones = Object.values(EXPOSED_ZONES).flatMap((p) => Object.values(p));
    assert.deepEqual([Object.keys(EXPOSED_ZONES).length, cantones.length, cantones.flat().length], [17, 143, 491]);
  });

  it('cada provincia y cada cantón existen con ese nombre, y ninguna parroquia se repite', () => {
    for (const [provincia, cantones] of Object.entries(EXPOSED_ZONES)) {
      assert.ok((ECUADOR_PROVINCES as readonly string[]).includes(provincia), provincia);
      for (const [canton, parroquias] of Object.entries(cantones)) {
        assert.ok(CITIES.some((c) => c.province === provincia && c.canton === canton), `${provincia}: ${canton}`);
        assert.equal(new Set(parroquias).size, parroquias.length, canton);
      }
    }
  });

  it('cada parroquia se escribe como en la división política, con sus tildes', () => {
    // El registro oficial dice «Qumbe», pero la parroquia y su gobierno usan «Cumbe»
    const DISTINTAS: Record<string, string> = { 'San Antonio de Cumbe': 'San Antonio de Qumbe' };
    const letras = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '');
    for (const [provincia, cantones] of Object.entries(EXPOSED_ZONES)) {
      const file = path.resolve(import.meta.dirname, '../public/geo/parroquias', `${PROVINCES[provincia].code}.geojson`);
      const oficiales = new Set(JSON.parse(fs.readFileSync(file, 'utf8')).features.map((f: any) => letras(f.properties.parroquia)));
      const raras = Object.values(cantones).flat().filter((p) => !oficiales.has(letras(DISTINTAS[p] ?? p)));
      assert.deepEqual(raras, [], provincia);
    }
  });

  it('en Quito nombra diez parroquias y no la ciudad', () => {
    assert.equal(EXPOSED_ZONES.Pichincha.Quito.length, 10);
    assert.ok(!EXPOSED_ZONES.Pichincha.Quito.includes('Quito'));
  });
});
