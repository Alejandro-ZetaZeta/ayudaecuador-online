import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { expandQueryOntology } from '../src/lib/humanitarianOntology.ts';
import { searchInProcess } from '../server/inProcessIndex.ts';
import type { PreviewCenter } from '../src/types/sitedeck.ts';

function centerFixture(partial: Partial<PreviewCenter> & Pick<PreviewCenter, 'slug' | 'name' | 'needs'>): PreviewCenter {
  return {
    entity_type: 'ministerio',
    sector: 'publico',
    province: 'Manabí',
    canton: 'Portoviejo',
    address_line: 'Centro de prueba',
    operating_hours: '08:00-18:00',
    operational_status: 'activo',
    capacity_level: 'alta',
    latitude: -1.05,
    longitude: -80.45,
    emergency_types: ['inundaciones'],
    accepted_types: ['ropa', 'saneamiento'],
    updates: [],
    ...partial,
  };
}

describe('ontología de búsqueda humanitaria', () => {
  it('expande calzado hacia botas y no mezcla pañales', () => {
    const expanded = expandQueryOntology('calzado');
    assert.equal(expanded.concepts.includes('calzado'), true);
    assert.equal(expanded.expandedTokens.includes('botas'), true);
    assert.equal(expanded.expandedTokens.includes('zapatos'), true);
    assert.equal(expanded.expandedTokens.includes('panales'), false);
    assert.equal(expanded.concepts.includes('ropa'), false);
    assert.equal(expanded.concepts.includes('panales'), false);
  });

  it('buscar botas no coincide con centros que solo piden pañales', () => {
    const centers = [
      centerFixture({
        slug: 'solo-panales',
        name: 'Punto de higiene',
        needs: [{ category: 'saneamiento', item_name: 'Artículos de aseo, pañales y repelentes', urgency: 'media', quantity_needed: 'Abierta' }],
      }),
      centerFixture({
        slug: 'con-botas',
        name: 'Punto con calzado',
        needs: [{ category: 'ropa', item_name: 'Calzado, botas de caucho y zapatos', urgency: 'media', quantity_needed: 'Abierta' }],
      }),
    ];

    const botas = searchInProcess('botas', { centers, sources: [], activities: [] });
    assert.equal(botas.hits.some((hit) => hit.id === 'con-botas'), true);
    assert.equal(botas.hits.some((hit) => hit.id === 'solo-panales'), false);

    const calzado = searchInProcess('calzado', { centers, sources: [], activities: [] });
    assert.equal(calzado.hits.some((hit) => hit.id === 'con-botas'), true);
    assert.equal(calzado.hits.some((hit) => hit.id === 'solo-panales'), false);
    assert.equal(calzado.expanded_concepts.includes('calzado'), true);
  });

  it('no usa coincidencias de subcadena demasiado amplias en sinónimos', () => {
    const expanded = expandQueryOntology('pan');
    assert.equal(expanded.concepts.includes('panales'), false);
    assert.equal(expanded.expandedTokens.includes('panales'), false);
  });
});
