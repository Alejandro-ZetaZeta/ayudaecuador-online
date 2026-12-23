import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Item } from '../src/public/data.ts';
import { byProvince, newestOf, toCsv, type Records } from '../src/public/dataExport.ts';

const NOW = Date.parse('2026-12-23T12:00:00-05:00');
const item = (over: Partial<Item>): Item => ({
  id: 'a', title: 'Título', sub: 'Calle 1', provinces: ['Manabí'], point: null, facts: [], at: '2026-12-23T11:00:00-05:00', freshHours: 6, source: 'https://ejemplo.ec/1', ...over,
});
const records = (over: Partial<Records>): Records => ({ centros: [], albergues: [], vias: [], alertas: [], necesidades: [], ...over });

describe('datos para descargar', () => {
  it('cuenta una alerta en cada provincia que cubre', () => {
    const rows = byProvince(records({ alertas: [item({ provinces: ['Manabí', 'Guayas'] })], vias: [item({})] }));
    assert.deepEqual(rows, [{ province: 'Guayas', counts: { alertas: 1 } }, { province: 'Manabí', counts: { alertas: 1, vias: 1 } }]);
  });

  it('compara fechas por momento, no por texto', () => {
    assert.equal(newestOf([item({ at: '2026-12-23T04:00:00Z' }), item({ at: '2026-12-22T23:30:00-05:00' }), item({ at: '' })]), '2026-12-22T23:30:00-05:00');
  });

  it('escapa comas, comillas y fórmulas, y conserva coordenadas negativas', () => {
    const csv = toCsv(records({ centros: [item({ title: '=HYPERLINK("x")', sub: 'Calle 1, Manta', point: { lat: -0.95, lng: -80.7 } })] }), NOW);
    assert.ok(csv.startsWith('\ufeffid,tipo,'));
    assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
    assert.ok(csv.includes('"Calle 1, Manta"'));
    assert.ok(csv.includes(',-0.95,-80.7,'));
  });

  it('marca lo que ya pudo cambiar y siempre incluye fecha y fuente', () => {
    const [, fresh, old] = toCsv(records({ vias: [item({}), item({ at: '2026-12-22T08:00:00-05:00' })] }), NOW).split('\r\n');
    assert.ok(fresh.endsWith('2026-12-23T11:00:00-05:00,no,https://ejemplo.ec/1'));
    assert.ok(old.endsWith('2026-12-22T08:00:00-05:00,sí,https://ejemplo.ec/1'));
  });
});
