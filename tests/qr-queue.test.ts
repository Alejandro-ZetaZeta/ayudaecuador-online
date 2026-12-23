import assert from 'node:assert/strict';
import test from 'node:test';
import { enqueueQr, QR_QUEUE_KEY, readQrQueue, sendQr, syncQrQueue } from '../src/lib/qrQueue.ts';

const first = { folio: 'DON-EC-20261222-AAAA', idempotency_key: 'a', payload: { receiver_name: 'Bodega A' } };
const second = { folio: 'DON-EC-20261222-BBBB', idempotency_key: 'b', payload: { receiver_name: 'Bodega B' } };

function memory(raw = JSON.stringify([first])) {
  return {
    getItem(key: string) {
      assert.equal(key, QR_QUEUE_KEY);
      return raw;
    },
    setItem(key: string, value: string) {
      assert.equal(key, QR_QUEUE_KEY);
      raw = value;
    },
  };
}

function accepted(folio: string) {
  return Response.json({ donation: { folio, qr_confirmation: { confirmed_at: '2026-12-22T17:00:00Z' } } });
}

for (const format of ['segundos', 'fecha HTTP']) {
  test('un 429 respeta Retry-After en ' + format + ' incluso al reabrir y pulsar Sincronizar', async t => {
    const now = Date.parse('2026-12-22T17:00:00Z');
    t.mock.timers.enable({ apis: ['Date'], now });
    const storage = memory();
    enqueueQr(storage, second);
    const sent: string[] = [];
    const request: typeof fetch = async (_url, options) => {
      sent.push(new Headers(options?.headers).get('Idempotency-Key')!);
      assert.equal(JSON.parse(String(options?.body)).source_mode, 'offline_sync');
      if (sent.length === 1) {
        const value = format === 'segundos' ? '60' : new Date(now + 60_000).toUTCString();
        return new Response('espera', { status: 429, headers: { 'Retry-After': value } });
      }
      return accepted(sent.length === 2 ? first.folio : second.folio);
    };
    const initial = await syncQrQueue(storage, false, request);
    assert.equal(initial.synced, 0);
    assert.equal(initial.queue.length, 2);
    assert.equal(initial.queue[0].retry_at, now + 60_000);
    const reopened = memory(storage.getItem(QR_QUEUE_KEY));
    t.mock.timers.tick(59_999);
    await syncQrQueue(reopened, true, request);
    assert.deepEqual(sent, ['a']);
    t.mock.timers.tick(1);
    assert.deepEqual(await syncQrQueue(reopened, false, request), { synced: 2, queue: [] });
    assert.deepEqual(sent, ['a', 'a', 'b']);
  });
}

test('una respuesta incompleta, de otro lote o temporal nunca borra el recibo', async () => {
  for (const respond of [
    () => new Response(null, { status: 503 }),
    () => new Response(null, { status: 408 }),
    () => new Response('<html>'),
    () => accepted(second.folio),
    () => Response.json({ donation: { folio: first.folio, qr_confirmation: {} } }),
    () => Response.json({ donation: { folio: first.folio, qr_confirmation: { confirmed_at: 'pendiente' } } }),
    () => Response.json({ donation: { folio: first.folio } }),
    () => { throw new TypeError('Sin señal'); },
  ]) {
    const storage = memory();
    const before = Date.now();
    const { queue, synced } = await syncQrQueue(storage, false, async () => respond());
    assert.equal(synced, 0);
    assert.equal(queue.length, 1);
    assert.deepEqual(queue[0].payload, first.payload);
    assert.equal(queue[0].idempotency_key, first.idempotency_key);
    assert.ok(queue[0].retry_at! >= before + 5000);
  }
});

test('el rechazo queda visible sin repetirse automáticamente y permite reintento manual', async () => {
  const storage = memory();
  const rejected = await syncQrQueue(storage, false, async () =>
    Response.json({ error: 'Revisar lote' }, { status: 422 }));
  assert.equal(rejected.queue[0].error, 'Revisar lote');
  const retry = () => Promise.resolve(accepted(first.folio));
  assert.deepEqual(await syncQrQueue(storage, false, retry), rejected);
  assert.deepEqual(await syncQrQueue(storage, true, retry), { synced: 1, queue: [] });
});

test('se conserva el nuevo recibo encolado durante una petición y se evita duplicar una clave', async () => {
  const storage = memory();
  const result = await syncQrQueue(storage, false, async () => {
    enqueueQr(storage, second);
    enqueueQr(storage, second);
    return accepted(first.folio);
  });
  assert.deepEqual(result, { synced: 1, queue: [second] });
});

test('un envío iniciado en línea también conserva su clave al recibir un 429', async () => {
  const result = await sendQr(first, async () => new Response(null, { status: 429 }));
  assert.equal(result.ok, false);
  assert.equal(result.pending.idempotency_key, first.idempotency_key);
  assert.ok(result.pending.retry_at);
});

test('no sobrescribe datos dañados ni presenta como guardado un fallo de almacenamiento', () => {
  for (const raw of ['{', '{}', '[null]', '[{"folio":"incompleto"}]']) {
    const storage = memory(raw);
    assert.throws(() => enqueueQr(storage, first));
    assert.equal(storage.getItem(QR_QUEUE_KEY), raw);
  }
  const storage = memory();
  storage.setItem = () => { throw new Error('Sin espacio'); };
  assert.throws(() => enqueueQr(storage, second), /Sin espacio/);
  assert.deepEqual(readQrQueue(storage), [first]);
});

test('si la sesión venció se conservan los recibos y salen al volver a entrar', async () => {
  const storage = memory();
  enqueueQr(storage, second);
  let calls = 0;
  const expired: typeof fetch = async () => { calls++; return new Response('{}', { status: 401 }); };
  const { queue } = await syncQrQueue(storage, false, expired);
  assert.equal(calls, 1);
  assert.equal(queue.length, 2);
  assert.equal(queue[0].needs_login, true);
  assert.equal(queue[0].error, undefined);
  const request: typeof fetch = async url => accepted(String(url).includes(first.folio) ? first.folio : second.folio);
  assert.deepEqual(await syncQrQueue(storage, true, request), { synced: 2, queue: [] });
});
