import assert from 'node:assert/strict';
import { it } from 'node:test';
import { EL_NINO_2026_RECORDS } from '../server/elNino2026Seed.ts';
import { jsonFetch, startTestServer } from './helpers.ts';

it('Manabí, 23 de diciembre: los pedidos de agua y de alimento para perros y el socavón salen en público, sin punto y sin decir quién pide', { timeout: 60000 }, async () => {
  const server = await startTestServer();
  try {
    const { body } = await jsonFetch(`${server.baseUrl}/api/v1/intake?curation_state=aprobado`);
    for (const [id, estado] of [['n-06', 'abierta'], ['n-22', 'abierta'], ['v-39', 'paso_parcial']]) {
      const r = EL_NINO_2026_RECORDS.find((x) => x.id === id)!;
      const publico = (body.items as any[]).find((i) => i.id === `in_seed_${id}`);
      assert.equal(publico?.operational_status, estado, id);
      assert.equal(publico.latitude, null, id);
      assert.equal(r.source_name, 'Polimétrica', id);
      assert.equal(EL_NINO_2026_RECORDS.filter((x) => x.source_uri === r.source_uri).length, 1, id);
    }
    assert.match(EL_NINO_2026_RECORDS.find((x) => x.id === 'n-22')!.summary, /^Pedido de una vecina del barrio:/);
  } finally {
    await server.stop();
  }
});
