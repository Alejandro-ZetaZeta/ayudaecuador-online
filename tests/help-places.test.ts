import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asShelter, pickHelp, readPlaces } from '../src/public/help.ts';
import type { Item } from '../src/public/data.ts';
import { HELP_HOURS, helpExpiresAt, type HelpPlace } from '../src/types/centerHelp.ts';

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const place = (changes: Partial<HelpPlace> = {}): HelpPlace => {
  const confirmed_at = changes.confirmed_at ?? ago(1);
  return {
    slug: 'parroquia', name: 'Parroquia Inventada', province: 'Manabí', canton: 'Manta', address_line: 'Calle 13', latitude: -0.95, longitude: -80.72,
    location_precision: 'verificada', types: ['agua'], hours: '9:00 a 13:00', notes: '', confirmed_at, expires_at: helpExpiresAt(confirmed_at), ...changes,
  };
};
const read = (...places: HelpPlace[]) => readPlaces({ places });
const shelter = (changes: Partial<Item> = {}): Item => asShelter({
  id: 'a-1', title: 'Refugio', sub: 'San Vicente, Manabí', provinces: ['Manabí'], point: null, facts: [], at: ago(2), freshHours: 48, source: null, ...changes,
});
const ids = (items: Item[]) => items.map((i) => i.id);

describe('lista de «Dónde hay ayuda»', () => {
  it('cada lugar dice qué entrega, cuándo, qué hay que saber y cómo llegar', () => {
    const [item] = read(place({ types: ['agua', 'comida'], notes: 'Lleva tu botellón.' }));
    assert.deepEqual([item.title, item.sub, item.gives], ['Parroquia Inventada', 'Calle 13. Manta, Manabí', ['agua', 'comida']]);
    assert.deepEqual(item.facts, [['Horario', '9:00 a 13:00'], ['Ten en cuenta', 'Lleva tu botellón.']]);
    assert.match(item.action!.href, /destination=-0\.95%2C-80\.72$/);
    assert.deepEqual(read(place())[0].facts.map(([label]) => label), ['Horario']);
  });

  it('con un punto aproximado guía por la dirección, y lo dice', () => {
    const [item] = read(place({ location_precision: 'aproximada' }));
    assert.match(decodeURIComponent(item.action!.href), /Calle 13, Manta, Manabí, Ecuador$/);
    assert.ok(item.facts.some(([label, value]) => label === 'Ubicación' && /aproximado/.test(value)));
  });

  it('las siglas y códigos de la lista oficial no llegan a la gente', () => {
    const [item] = read(place({ name: 'Punto oficial MTDH en Manta, Los Esteros', address_line: 'Calle Oliva Miranda (ref. 28M2+V6P)' }));
    assert.equal(item.title, 'Punto del Ministerio en Manta, Los Esteros');
    assert.equal(item.sub, 'Calle Oliva Miranda. Manta, Manabí');
  });

  it('una copia guardada en el teléfono no enseña lo que ya venció', () => {
    const items = read(place({ slug: 'viejo', confirmed_at: ago(HELP_HOURS + 1) }), place({ slug: 'nuevo' }));
    assert.deepEqual(ids(pickHelp(items, [], '', null)), ['nuevo']);
  });

  it('filtra por lo que se busca y por provincia', () => {
    const items = [...read(place({ slug: 'agua' }), place({ slug: 'salud', types: ['salud'], province: 'El Oro' })), shelter()];
    assert.deepEqual(ids(pickHelp(items, [], '', null)), ['agua', 'salud', 'a-1']);
    assert.deepEqual(ids(pickHelp(items, ['agua', 'comida'], '', null)), ['agua']);
    assert.deepEqual(ids(pickHelp(items, ['techo'], '', null)), ['a-1']);
    assert.deepEqual(ids(pickHelp(items, ['salud'], 'Manabí', null)), []);
  });

  it('primero lo más cercano; lo que nadie ha confirmado queda al final y lo avisa', () => {
    const near = { lat: -0.95, lng: -80.72 };
    const items = [
      shelter({ id: 'viejo', at: ago(80), point: near }), ...read(place({ slug: 'lejos', latitude: -3.2 }), place({ slug: 'cerca' })), shelter({ id: 'sin-punto' }),
    ];
    assert.deepEqual(ids(pickHelp(items, [], '', near)), ['cerca', 'lejos', 'sin-punto', 'viejo']);
    assert.deepEqual(items[0].state, { tone: 'warn', label: 'Dato de hace 3 días' });
    assert.equal(shelter().state, undefined);
  });
});
