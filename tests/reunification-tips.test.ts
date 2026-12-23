import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { sha256Hex, startTestServer, TEST_ADMIN_TOKEN } from './helpers.ts';

const receiver = 'Equipo de prueba';
const contactKey = randomUUID();
const token = randomUUID();
const valid = {
  receiver,  province: 'Manabí', canton: 'Cantón ficticio', sector: 'Sector Simulado',
  when: 'Hace menos de una hora', garment: 'Camiseta', color: 'Azul', consent: true,
};

async function fixture(t: TestContext, dir?: string, overrides: Record<string, string> = {}) {
  const root = dir ?? await mkdtemp(join(tmpdir(), 'tips-test-'));
  if (!dir) t.after(() => rm(root, { recursive: true, force: true }));
  const server = await startTestServer({
    PERSISTENCE_DIR: root, PERSISTENCE_DISABLED: '0', PHASE2_TIP_RECEIVER: receiver,
    PHASE2_TIP_TOKEN_SHA256: sha256Hex(token), PHASE2_CONTACT_KEY: contactKey, ...overrides,
  });
  let stopped = false;
  const stop = async () => {
    if (!stopped) {
      stopped = true;
      await server.stop();
    }
  };
  t.after(stop);
  const base = server.baseUrl + '/api/v2/reunification';
  async function call(path: string, status: number, body?: object, credential?: string) {
    const response = await fetch(base + '/tips' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(credential ? { Authorization: 'Bearer ' + credential } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, status, path);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    return response.json();
  }
  const publicView = async () => (await fetch(base + '/cases')).json();
  return { call, stop, root, publicView };
}

test('la recepción de testigos queda cerrada sin configuración completa y durable', async t => {
  for (const missing of ['PHASE2_TIP_RECEIVER', 'PHASE2_TIP_TOKEN_SHA256', 'PHASE2_CONTACT_KEY', 'PERSISTENCE_DISABLED']) {
    const { call, stop } = await fixture(t, undefined, { [missing]: missing === 'PERSISTENCE_DISABLED' ? '1' : '' });
    assert.deepEqual(await call('/channel', 200), { enabled: false });
    await call('', 503, { ...valid, receipt: randomUUID() });
    await call('/inbox', 503, undefined, token);
    await stop();
  }
});

test('una raíz inexistente se crea cuando el directorio padre permite escribir', async t => {
  const parent = await mkdtemp(join(tmpdir(), 'tips-create-root-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, 'data');
  const { call } = await fixture(t, root);
  assert.deepEqual(await call('/channel', 200), { enabled: true, receiver });
  assert.equal((await call('', 201, { ...valid, receipt: randomUUID() })).state, 'saved');
});

test('una ruta prohibida no crea directorios antes de ser rechazada', async t => {
  const root = join(process.cwd(), 'dist', `tips-forbidden-${randomUUID()}`);
  t.after(() => rm(root, { recursive: true, force: true }));
  const { call } = await fixture(t, root);
  assert.deepEqual(await call('/channel', 200), { enabled: false });
  await assert.rejects(readdir(root), { code: 'ENOENT' });
});

test('un testigo aporta solo una pista aproximada sin fotos, datos adicionales ni tutela', async t => {
  const { call, publicView, root } = await fixture(t);
  const before = await publicView();
  const receipt = randomUUID();
  const data = { ...valid, receipt };
  assert.deepEqual(await call('/channel', 200), { enabled: true, receiver });
  for (const change of [
    { consent: false }, { photo_data_url: 'imagen' }, { reporter_name: 'Ejemplo' },
    { sector: 'Calle 123' }, { province: 'Otra' }, { receipt: 'desconocido' },
  ]) await call('', 422, { ...data, ...change });
  await call('', 409, { ...data, receiver: 'Destino distinto' });
  const first = await call('', 201, data);
  await call('', 409, { ...data, color: 'Rojo' });
  assert.deepEqual(await call('', 200, data), first);
  assert.equal(first.state, 'saved');
  assert.equal(first.receiver, receiver);
  assert.doesNotMatch(JSON.stringify(first), /Simulado|ficticio|Camiseta|receipt|token|id"/);
  assert.deepEqual(await publicView(), before);
  assert.equal((await call('/inbox', 200, undefined, token)).items.length, 1);
  const disk = await readFile(join(root, 'phase2-tips.json'), 'utf8');
  for (const value of [valid.sector, valid.garment, valid.canton, receipt, token, contactKey]) {
    assert.equal(disk.includes(value), false);
  }
});

test('reiniciar conserva la pista cifrada y solo el receptor puede abrirla y confirmar recepción', async t => {
  const first = await fixture(t);
  const receipt = randomUUID();
  await first.call('', 201, { ...valid, receipt });
  await first.stop();
  const replacement = randomUUID();
  const changed = await fixture(t, first.root, { PHASE2_TIP_TOKEN_SHA256: sha256Hex(replacement) });
  assert.deepEqual(await changed.call('/inbox', 200, undefined, replacement), { items: [] });
  await changed.stop();
  const { call } = await fixture(t, first.root);
  await call('/inbox', 401);
  await call('/inbox', 403, undefined, TEST_ADMIN_TOKEN);
  const { items } = await call('/inbox', 200, undefined, token);
  assert.equal(items.length, 1);
  const id = items[0].id;
  assert.notEqual(id, receipt);
  assert.doesNotMatch(JSON.stringify(items), /Simulado|ficticio|Camiseta/);
  await call('/status', 404, { receipt: id });
  await call('/read', 401, { id, purpose: 'triage' });
  await call('/read', 422, { id }, token);
  await call('/acknowledge', 409, { id }, token);
  const read = await call('/read', 200, { id, purpose: 'triage' }, token);
  assert.equal(read.tip.sector, valid.sector);
  assert.equal((await call('/status', 200, { receipt })).state, 'saved');
  await call('/acknowledge', 403, { id }, TEST_ADMIN_TOKEN);
  const ack = await call('/acknowledge', 200, { id }, token);
  assert.equal(ack.state, 'received');
  assert.deepEqual(await call('/acknowledge', 200, { id }, token), ack);
  assert.deepEqual(await call('/status', 200, { receipt }), ack);
  assert.deepEqual(await call('', 200, { ...valid, receipt }), ack);
  assert.deepEqual(await call('/inbox', 200, undefined, token), { items: [] });
  await call('/read', 404, { id, purpose: 'triage' }, token);
});

test('retirar la pista impide reabrirla y repetir el envío no crea otra copia', async t => {
  const { call } = await fixture(t);
  const receipt = randomUUID();
  await call('', 201, { ...valid, receipt });
  const { items: [{ id }] } = await call('/inbox', 200, undefined, token);
  await call('/withdraw', 404, { receipt: randomUUID() });
  assert.equal((await call('/withdraw', 200, { receipt })).state, 'withdrawn');
  assert.equal((await call('', 200, { ...valid, receipt })).state, 'withdrawn');
  await call('/read', 404, { id, purpose: 'triage' }, token);
  await call('/acknowledge', 404, { id }, token);
  assert.equal((await call('/inbox', 200, undefined, token)).items.length, 0);
});

test('una clave equivocada o un archivo dañado no permiten confirmar un guardado ni reemplazar datos', async t => {
  const first = await fixture(t);
  const receipt = randomUUID();
  await first.call('', 201, { ...valid, receipt });
  await first.stop();
  const file = join(first.root, 'phase2-tips.json');
  const content = await readFile(file, 'utf8');
  const other = await fixture(t, first.root, { PHASE2_CONTACT_KEY: randomUUID() });
  await other.call('', 503, { ...valid, receipt: randomUUID() });
  await other.call('/inbox', 503, undefined, token);
  await other.stop();
  assert.equal(await readFile(file, 'utf8'), content);
  await writeFile(file, '{');
  const damaged = await fixture(t, first.root);
  await damaged.call('', 503, { ...valid, receipt: randomUUID() });
  assert.equal(await readFile(file, 'utf8'), '{');
  assert.ok((await readdir(first.root)).includes('phase2-tips.json'));
});

test('el contenido y los rastros de acceso desaparecen al vencer las 24 horas', async t => {
  const { root, call, stop } = await fixture(t);
  const receipt = randomUUID();
  const saved = await call('', 201, { ...valid, receipt });
  const { items: [{ id }] } = await call('/inbox', 200, undefined, token);
  await call('/read', 200, { id, purpose: 'triage' }, token);
  await call('/read', 200, { id, purpose: 'followup' }, token);
  await call('/acknowledge', 200, { id }, token);
  await call('', 201, { ...valid, receipt: randomUUID() });
  await stop();
  const { TipInbox } = await import('../server/reunificationTipStore.ts');
  const store = new TipInbox(receiver, sha256Hex(token), contactKey, root);
  const entries = store.current();
  assert.equal(entries.length, 2);
  assert.equal(entries[0].tip, undefined);
  assert.deepEqual(entries[0].accesses.map(a => a.purpose), ['triage', 'followup']);
  assert.ok(entries[0].accesses.every(a => a.recipient && a.at));
  assert.equal(Date.parse(saved.expires_at) - Date.parse(saved.saved_at), 86_400_000);
  assert.deepEqual(store.current(Date.parse(entries[1].expires_at)), []);
  await assert.rejects(readFile(join(root, 'phase2-tips.json')), { code: 'ENOENT' });
});

test('sin acceso al directorio no se ofrece la bandeja ni se devuelve un falso comprobante', async t => {
  const root = await mkdtemp(join(tmpdir(), 'tips-readonly-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'archivo');
  await writeFile(file, 'contenido previo');
  const { call } = await fixture(t, file);
  await call('/channel', 503);
  await call('', 503, { ...valid, receipt: randomUUID() });
  assert.equal(await readFile(file, 'utf8'), 'contenido previo');
});

test('si el almacenamiento deja de estar disponible, el canal devuelve 503', async t => {
  const { call, root } = await fixture(t);
  assert.deepEqual(await call('/channel', 200), { enabled: true, receiver });
  await rm(root, { recursive: true, force: true });
  await call('/channel', 503);
  await call('', 503, { ...valid, receipt: randomUUID() });
});
