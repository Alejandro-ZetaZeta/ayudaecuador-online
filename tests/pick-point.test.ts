import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isInEcuador, PROVINCE_START, readPastedPoint } from '../src/lib/pickPoint.ts';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';

it('el mapa sabe dónde empezar en todas las provincias', () => {
  assert.deepEqual(Object.keys(PROVINCE_START).sort(), [...ECUADOR_PROVINCES].sort());
  for (const [lat, lng] of Object.values(PROVINCE_START)) assert.ok(isInEcuador({ lat, lng }));
});

it('lee lo que se copia de Google Maps', () => {
  const place = { lat: -2.8924, lng: -78.7782 };
  for (const text of [
    '-2.8924, -78.7782',
    'https://www.google.com/maps?q=-2.8924,-78.7782',
    'https://www.google.com/maps/@-2.8924,-78.7782,17z',
    'https://www.google.com/maps/place/X/@-2.9,-78.8,15z/data=!3m1!4b1!3d-2.8924!4d-78.7782',
  ]) assert.deepEqual(readPastedPoint(text), place, text);
  for (const text of ['', 'Gualaceo', '40.4168, -3.7038', 'https://maps.app.goo.gl/abc']) assert.equal(readPastedPoint(text), null, text);
});
