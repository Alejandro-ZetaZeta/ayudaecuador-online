import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PreviewCenter } from '../src/types/sitedeck.ts';
import { centerPinPalette, centerZoom } from '../src/lib/osmFallback.ts';

describe('respaldo de mapa OpenStreetMap', () => {
  it('asigna símbolo y color según el estado y la urgencia del centro', () => {
    assert.equal(centerPinPalette({ operational_status: 'activo', needs: [] }).glyph, '+');
    assert.equal(centerPinPalette({ operational_status: 'saturado', needs: [] }).glyph, 'S');
    assert.equal(centerPinPalette({ operational_status: 'cerrado_temporal', needs: [] }).glyph, 'C');

    const criticalNeeds = [{ urgency: 'critica' }] as unknown as PreviewCenter['needs'];
    const critical = centerPinPalette({ operational_status: 'activo', needs: criticalNeeds });
    assert.equal(critical.glyph, '!');
    assert.equal(critical.background, '#b91c1c');
  });

  it('acerca hasta la calle, pero no tanto si el punto es aproximado', () => {
    assert.equal(centerZoom({ location_precision: 'verificada' }), 17);
    assert.equal(centerZoom({ location_precision: 'aproximada' }), 15);
    assert.equal(centerZoom({}), 15);
  });
});
