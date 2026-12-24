import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CITIES } from '../src/data/ecuadorCities.ts';
import { EXPOSED_ZONES } from '../src/data/sngrExposedZones.ts';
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

  it('en Quito nombra diez parroquias y no la ciudad', () => {
    assert.equal(EXPOSED_ZONES.Pichincha.Quito.length, 10);
    assert.ok(!EXPOSED_ZONES.Pichincha.Quito.includes('Quito'));
  });
});
