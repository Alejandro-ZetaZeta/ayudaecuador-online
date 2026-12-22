import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PreviewCenter } from '../src/types/sitedeck.ts';
import { buildOsmDirectionsUrl, centerPinPalette, haversineKm } from '../src/lib/osmFallback.ts';

describe('respaldo de mapa OpenStreetMap', () => {
  it('calcula la distancia en línea recta entre Quito y Guayaquil', () => {
    const km = haversineKm(-0.1837, -78.4851, -2.1939, -79.8812);
    assert.ok(Number.isFinite(km), 'la distancia debe ser un número finito');
    assert.ok(km > 240 && km < 300, `distancia inesperada: ${km}`);
  });

  it('arma el enlace de indicaciones con origen y destino', () => {
    const url = buildOsmDirectionsUrl(
      { lat: -0.1837, lng: -78.4851 },
      { lat: -2.1939, lng: -79.8812 }
    );
    assert.match(url, /^https:\/\/www\.openstreetmap\.org\/directions\?engine=fossgis_osrm_car&route=/);
    assert.ok(
      url.includes('-0.1837%2C-78.4851%3B-2.1939%2C-79.8812'),
      `ruta inesperada en el enlace: ${url}`
    );
  });

  it('asigna símbolo y color según el estado y la urgencia del centro', () => {
    assert.equal(centerPinPalette({ operational_status: 'activo', needs: [] }).glyph, '+');
    assert.equal(centerPinPalette({ operational_status: 'saturado', needs: [] }).glyph, 'S');
    assert.equal(centerPinPalette({ operational_status: 'cerrado_temporal', needs: [] }).glyph, 'C');

    const criticalNeeds = [{ urgency: 'critica' }] as unknown as PreviewCenter['needs'];
    const critical = centerPinPalette({ operational_status: 'activo', needs: criticalNeeds });
    assert.equal(critical.glyph, '!');
    assert.equal(critical.background, '#b91c1c');
  });
});
