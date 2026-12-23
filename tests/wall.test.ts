import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { TEST_ADMIN_TOKEN, curatorTokenHeader, jsonFetch, startTestServer, type StartedServer } from './helpers.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const admin = curatorTokenHeader(TEST_ADMIN_TOKEN);

describe('muro de ayuda', { timeout: 60000 }, () => {
  let server: StartedServer;
  let dir: string;
  const call = (method: string, route = '', body?: unknown, headers: Record<string, string> = {}) =>
    jsonFetch(`${server.baseUrl}/api/v1/muro${route}`, {
      method,
      headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const photo = async (id: string, headers = {}) => (await fetch(`${server.baseUrl}/api/v1/muro/${id}/fotos/0`, { headers })).status;
  const post = { kind: 'gente', text: '20 fundas de comida', province: 'Manabí', photos: [PNG], consent: true, may_publish: true, lopdp_consent_accepted: true };
  const start = async () => { server = await startTestServer({ UPLOADS_DIR: dir, LOPDP_HMAC_KEY: '' }); };

  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayudaec-muro-'));
    await start();
  });
  after(async () => {
    await server?.stop();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('nada sale sin aprobación, se puede retirar y borrar elimina la foto', async () => {
    const [a, b] = await Promise.all([call('POST', '', { ...post, idempotency_key: 'k' }), call('POST', '', { ...post, idempotency_key: 'k' })]);
    const id = a.body.id as string;
    assert.equal(b.body.id, id);
    assert.equal((await call('GET')).body.count, 0);
    assert.equal(await photo(id), 404);
    assert.equal(await photo(id, admin), 200);
    assert.equal((await call('GET', '/equipo')).res.status, 401);
    assert.equal((await call('PATCH', `/${id}`, { status: 'publicada', actor_role: 'super_admin' })).res.status, 401);
    assert.equal((await call('DELETE', `/${id}`)).res.status, 401);

    assert.equal((await call('PATCH', `/${id}`, { status: 'publicada' }, admin)).res.status, 200);
    await server.stop();
    await start();
    const [seen] = (await call('GET')).body.posts as Record<string, unknown>[];
    assert.equal(seen.name, '');
    assert.deepEqual(Object.keys(seen).sort(), ['created_at', 'id', 'kind', 'name', 'photos', 'place', 'province', 'text']);
    const stored = JSON.parse(await fs.readFile(path.join(dir, 'wall', `${id}.json`), 'utf8'));
    assert.ok(stored.lopdp_consent?.accepted_at, 'guarda la constancia de consentimiento');
    assert.equal(await photo(id), 200);

    const twin = await call('POST', '', post);
    const team = (await call('GET', '/equipo', undefined, admin)).body.posts as { id: string; same_photo_as: string | null }[];
    assert.equal(team.find((p) => p.id === twin.body.id)?.same_photo_as, id);

    await call('PATCH', `/${id}`, { status: 'pendiente' }, admin);
    assert.equal(await photo(id), 404);
    assert.equal((await call('DELETE', `/${id}`, undefined, admin)).res.status, 204);
    assert.equal((await fs.readdir(path.join(dir, 'wall-photos'))).some((f) => f.startsWith(id)), false);
  });

  it('respeta a quien no quiere publicarlo y pide lo necesario', async () => {
    const hidden = await call('POST', '', { ...post, may_publish: false });
    assert.equal((await call('PATCH', `/${hidden.body.id}`, { status: 'publicada' }, admin)).res.status, 422);
    assert.equal((await call('POST', '', { ...post, photos: [] })).res.status, 422);
    assert.equal((await call('POST', '', { ...post, consent: false })).res.status, 422);
    assert.equal((await call('POST', '', { kind: 'animo', text: 'Fuerza, Manabí' })).res.status, 201);
  });
});
