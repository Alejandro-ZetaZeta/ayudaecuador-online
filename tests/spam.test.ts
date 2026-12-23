import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { TEST_ADMIN_TOKEN, curatorTokenHeader, jsonFetch, startTestServer, type StartedServer } from './helpers.ts';

const admin = curatorTokenHeader(TEST_ADMIN_TOKEN);
const SPAM = 'BASURABOT';

describe('un bot no llena el sitio', { timeout: 60000 }, () => {
  let server: StartedServer;
  let dir: string;
  const call = (method: string, route: string, body?: unknown, headers: Record<string, string> = {}) =>
    jsonFetch(server.baseUrl + route, {
      method,
      headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayudaec-spam-'));
    server = await startTestServer({ UPLOADS_DIR: dir, UPLOADS_MAX_MB: '2' });
  });
  after(async () => {
    await server?.stop();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('la bitácora de voluntarios sale en público solo cuando alguien la valida', async () => {
    const MARK = 'BITACORAPRUEBA';
    const route = '/api/v1/volunteers/activities';
    const sent = await call('POST', route, { volunteer_code: 'VOL-PRUEBA', province: 'Loja', summary: `${MARK} bitácora, llama al 0991234567`, hours: 2 });
    assert.equal(sent.res.status, 201);
    const open = [route, `${route}?status=registrado`, '/api/v1/public/activities.csv', '/api/v1/public/alerts.json', '/api/v1/timeline'];
    for (const url of open) assert.ok(!(await (await fetch(server.baseUrl + url)).text()).includes(MARK), url);
    // El buscador repite la consulta en su respuesta: se mira solo lo que encontró.
    assert.deepEqual((await call('GET', `/api/v1/search/semantic?q=${MARK}`)).body.hits, []);
    assert.ok(JSON.stringify((await call('GET', route, undefined, admin)).body).includes(MARK));
    await call('PATCH', `${route}/${(sent.body.activity as { id: string }).id}/verify`, { status: 'verificado' }, admin);
    assert.ok(JSON.stringify((await call('GET', route)).body).includes(MARK));
  });

  it('lo que nadie revisó no sale en ninguna lista pública, pero el equipo sí lo ve', async () => {
    const sent: [string, Record<string, unknown>, string?][] = [
      ['/api/v1/emergencies', { title: `${SPAM} emergencia`, category: 'inundaciones', alert_level: 'roja', provinces: ['Manabí'], issuing_org: SPAM, summary: `${SPAM} descripción suficientemente larga`, source_url: 'https://1.1.1.1/x' }],
      ['/api/v1/sources', { title: `${SPAM} fuente`, issuer_name: SPAM, province: 'Loja', address_summary: `${SPAM} calle 123 y otra` }],
      ['/api/v1/governance/entities', { name: `${SPAM} entidad`, sector: 'ong', ruc_or_id: '0000000000001', province: 'Loja', address_line: 'Calle 123', representative_name: SPAM, private_contact: 'a@example.org' }],
      ['/api/v1/community/ideas', { title: `${SPAM} idea`, summary: `${SPAM} resumen largo de la idea` }],
      ['/api/v1/donations', { donor_name: `${SPAM} donante`, donor_contact: 'a@example.org', item_description: `${SPAM} agua`, quantity: '10', target_center_slug: 'mtdh-azuay-cuenca-sucre' }],
      ['/api/v1/factcheck', { headline: `${SPAM} rumor`, claim_summary: `${SPAM} afirmación larga aquí`, media_kind: 'texto' }],
    ];
    for (const [route, body] of sent) {
      assert.equal((await call('POST', route, body)).res.status, 201, route);
      assert.ok(!JSON.stringify((await call('GET', route)).body).includes(SPAM), `${route} muestra algo sin revisar`);
      assert.ok(JSON.stringify((await call('GET', route, undefined, admin)).body).includes(SPAM), `${route} no lo muestra al equipo`);
    }
    const delta = { event: { event_id: 'e1', idempotency_key: 'k1', origin_node_id: SPAM, origin_layer: 'edge_radio', entity_type: 'incident', entity_id: SPAM, next_state: 'reportado' } };
    await call('POST', '/api/v1/federated/deltas/sync', delta);
    for (const route of ['/api/v1/federated/state', '/api/v1/public/alerts.json', '/api/v1/public/offline-pack.lnd', '/api/v1/sources/export.lnd', `/api/v1/search/semantic?q=${SPAM}`]) {
      const text = await (await fetch(server.baseUrl + route)).text();
      // El buscador repite la consulta en su respuesta: se mira solo lo que encontró.
      const found = route.includes('semantic') ? JSON.stringify(JSON.parse(text).hits) : text;
      assert.ok(!found.includes(SPAM), route);
    }
  });

  it('el donante es anónimo salvo que pida lo contrario', async () => {
    const lot = { donor_contact: 'a@example.org', item_description: 'Agua embotellada', quantity: '10 cajas', target_center_slug: 'mtdh-azuay-cuenca-sucre' };
    const names: string[] = [];
    for (const extra of [{}, { donor_name: 'Ana Prueba' }, { donor_name: 'Ana Prueba', donor_public: true }]) {
      const { body } = await call('POST', '/api/v1/donations', { ...lot, ...extra });
      const { folio } = body.donation as { folio: string };
      await call('PATCH', `/api/v1/donations/${folio}/status`, { status: 'recibido_en_destino' }, admin);
      const lots = (await call('GET', '/api/v1/donations')).body.donations as { folio: string; donor_name: string }[];
      names.push(lots.find((l) => l.folio === folio)!.donor_name);
    }
    assert.deepEqual(names, ['Anónimo', 'Anónimo', 'Ana Prueba']);
    assert.equal((await call('GET', '/api/v1/donations?q=Ana')).body.count, 1);
  });

  it('si el disco se llena, el pedido entra sin fotos', async () => {
    const jpeg = Buffer.alloc(900_000, 1);
    jpeg.set([0xff, 0xd8, 0xff]);
    const photo = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    const ask = (photos: string[], idempotency_key?: string) => call('POST', '/api/v1/quick-reports', {
      idempotency_key,
      kind: 'ayuda', topic: 'rescate', phone: '0990000000', province: 'Manabí', place: 'Junto a la iglesia', photos,
    });
    assert.equal((await ask([photo, photo])).body.photos_saved, 2);
    const full = await ask([photo, photo], 'sin-espacio');
    assert.equal(full.res.status, 201);
    assert.equal(full.body.photos_saved, 0);
    const retry = await ask([photo, photo], 'sin-espacio');
    assert.equal(retry.res.status, 200);
    assert.deepEqual(retry.body, { id: full.body.id, photos_saved: 0 });
    assert.equal((await call('GET', '/api/v1/quick-reports', undefined, admin)).body.count, 2);
  });
});
