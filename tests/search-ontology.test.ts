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

  it('expande plurales habituales sin abrir coincidencias parciales', () => {
    assert.equal(expandQueryOntology('aguas').concepts.includes('agua'), true);
    assert.equal(expandQueryOntology('medicinas').concepts.includes('medicina'), true);
    assert.equal(expandQueryOntology('albergues').concepts.includes('albergue'), true);
    assert.equal(expandQueryOntology('pan').concepts.includes('panales'), false);
  });

  it('no indexa accepted_types para no devolver todos los centros oficiales', () => {
    const centers = [
      centerFixture({
        slug: 'acepta-agua-sin-pedirla',
        name: 'Punto de recepcion general',
        accepted_types: ['agua', 'alimentos'],
        needs: [{ category: 'ropa', item_name: 'Calzado y botas', urgency: 'media', quantity_needed: 'Abierta' }],
      }),
      centerFixture({
        slug: 'pide-agua',
        name: 'Punto que pide agua',
        accepted_types: ['agua'],
        needs: [{ category: 'agua', item_name: 'Agua embotellada sellada', urgency: 'alta', quantity_needed: 'Abierta' }],
      }),
    ];
    const result = searchInProcess('agua', { centers, sources: [], activities: [] });
    assert.equal(result.hits.some((hit) => hit.id === 'pide-agua'), true);
    assert.equal(result.hits.some((hit) => hit.id === 'acepta-agua-sin-pedirla'), false);
  });
});
