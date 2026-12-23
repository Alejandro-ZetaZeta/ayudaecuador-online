import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { OFFICIAL_ASAMBLEA_CENTERS } from '../src/data/officialAsambleaCenters.ts';
import { OFFICIAL_MTDH_CENTERS } from '../src/data/officialMtdhCenters.ts';
import { PUBLIC_EL_NINO_RECORDS, EL_NINO_2026_CUTOFF } from '../server/elNino2026Seed.ts';
import { buildPaquidermusSyncDocuments } from '../server/paquidermusSync.ts';
import { parsePaquidermusResult } from '../src/lib/parsePaquidermus.ts';

describe('serialización de sincronización Paquidermus', () => {
  it('incluye centers.lnd y el paquete relevante de El Niño sin ruido de voluntariado', () => {
    const documents = buildPaquidermusSyncDocuments({
      centers: [...OFFICIAL_MTDH_CENTERS, ...OFFICIAL_ASAMBLEA_CENTERS],
      emergencies: [],
      elNinoRecords: PUBLIC_EL_NINO_RECORDS,
      factChecks: [],
      volunteerStats: {
        total_volunteers: 9,
        total_activities: 3,
        verified_hours: 12,
        provinces_covered: 2,
      },
      cutoff: EL_NINO_2026_CUTOFF,
    });

    assert.deepEqual(documents.map((doc) => doc.filename), ['centers.lnd', 'offline-pack.lnd']);
    const centers = documents[0];
    const pack = documents[1];
    assert.equal(centers.body.includes('@claim'), true);
    assert.equal(centers.body.includes('Calzado, botas de caucho y zapatos'), true);
    assert.match(centers.body, /^accepted_items: .*botas de caucho/m);
    assert.match(pack.body, /^articulos_aceptados: .*botas de caucho/m);
    assert.equal(centers.body.includes('media_url:'), true);
    assert.equal(pack.body.includes('@block centro-'), true);
    assert.equal(pack.body.includes('elnino_'), true);
    assert.equal(pack.body.includes('resumen-voluntariado'), false);
    assert.equal(pack.body.includes('estado_verificacion: por_confirmar'), false);
    assert.equal(pack.bytes > 0, true);
    assert.equal(pack.sha256.length, 64);
  });

  it('parsea bloques de Paquidermus sin exigir JSON crudo en la UI', () => {
    const cards = parsePaquidermusResult({
      mode: 'hybrid',
      results: [
        {
          id: 'centro-demo',
          title: 'Punto Oficial MTDH',
          source: 'MTDH',
          excerpt: 'Recibe botas de caucho',
          provincia: 'Manabí',
        },
      ],
    });
    assert.equal(cards.length, 1);
    assert.equal(cards[0].title, 'Punto Oficial MTDH');
    assert.equal(cards[0].mode, 'hybrid');
    assert.equal(JSON.stringify(cards).includes('"results"'), false);
  });
});
