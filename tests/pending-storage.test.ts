import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { authorizePending, removePending, savePending, sendPending } from '../src/public/pending';
import {
  changePending, consentPending, deletePending, insertPending, openPending,
  pendingSnapshot, readPendingRecord, sealPending, type StoredPending,
} from '../src/public/pendingStorage';

function memoryDatabase(initial: StoredPending[] = []) {
  let data = new Map(initial.map((item) => [item.key, structuredClone(item)]));
  let tail = Promise.resolve();
  const factory = {
    open() {
      const request: any = {};
      queueMicrotask(() => {
        request.result = {
          close() {},
          transaction() {
            const tx: any = { error: null };
            let local: Map<string, StoredPending>;
            let aborted = false;
            let complete = false;
            let pending = 0;
            let release: () => void;
            const turn = tail;
            tail = new Promise<void>((resolve) => { release = resolve; });
            const ready = turn.then(() => { local = structuredClone(data); });
            const finish = () => queueMicrotask(() => {
              if (pending || aborted || complete) return;
              complete = true;
              data = local;
              tx.oncomplete?.();
              release();
            });
            tx.abort = () => {
              if (aborted) return;
              aborted = true;
              ready.then(() => { tx.onabort?.(); release(); });
            };
            const operation = (run: () => unknown) => {
              const req: any = {};
              pending++;
              ready.then(() => {
                if (aborted) return;
                try { req.result = structuredClone(run()); req.onsuccess?.(); }
                catch (error) { tx.error = error; tx.abort(); }
                pending--;
                finish();
              });
              return req;
            };
            tx.objectStore = () => ({
              getAll: () => operation(() => [...local.values()]),
              get: (key: string) => operation(() => local.get(key)),
              put: (item: StoredPending) => operation(() => { local.set(item.key, structuredClone(item)); return item.key; }),
              add: (item: StoredPending) => operation(() => {
                if (local.has(item.key)) throw new DOMException('duplicado', 'ConstraintError');
                local.set(item.key, structuredClone(item));
                return item.key;
              }),
              delete: (key: string) => operation(() => { local.delete(key); }),
            });
            ready.then(finish);
            return tx;
          },
        };
        request.onsuccess?.();
      });
      return request;
    },
  };
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: factory });
  return { rows: () => structuredClone([...data.values()]) };
}

const idb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
const xhrDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'XMLHttpRequest');
const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const now = Date.now;
const fixed = Date.parse('2026-12-23T12:00:00Z');
const saved_at = new Date(fixed).toISOString();
const payload = (key: string) => ({
  kind: 'ayuda', idempotency_key: key, written_at: saved_at,
  phone: '0991234567', details: 'Necesito medicina', photos: ['data:image/jpeg;base64,privada'],
});
const legacy = (key: string): StoredPending => ({ key, kind: 'ayuda', saved_at, payload: payload(key) });

beforeEach(() => {
  Date.now = () => fixed;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
});
afterEach(() => {
  Date.now = now;
  if (idb) Object.defineProperty(globalThis, 'indexedDB', idb);
  else Reflect.deleteProperty(globalThis, 'indexedDB');
  if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
  else Reflect.deleteProperty(globalThis, 'window');
  if (xhrDescriptor) Object.defineProperty(globalThis, 'XMLHttpRequest', xhrDescriptor);
  else Reflect.deleteProperty(globalThis, 'XMLHttpRequest');
  if (cryptoDescriptor) Object.defineProperty(globalThis, 'crypto', cryptoDescriptor);
  else Reflect.deleteProperty(globalThis, 'crypto');
});

function network(reply: (xhr: any) => void = (xhr) => xhr.respond(200, { id: 'AE-123', photos_saved: 1 })) {
  const requests: Record<string, unknown>[] = [];
  Object.defineProperty(globalThis, 'XMLHttpRequest', {
    configurable: true,
    value: class {
      upload = {};
      onload?: () => void;
      status = 0;
      responseText = '';
      open() {}
      setRequestHeader() {}
      send(body: string) { requests.push(JSON.parse(body)); queueMicrotask(() => reply(this)); }
      respond(status: number, body: unknown) { this.status = status; this.responseText = JSON.stringify(body); this.onload?.(); }
    },
  });
  return requests;
}

test('cifra todo el contenido con una clave no exportable por registro y valida su identidad', async () => {
  const item = legacy('privado');
  const first = await sealPending(payload(item.key), item);
  const second = await sealPending(payload(item.key), item);
  assert.equal(first.secretKey.extractable, false);
  assert.notDeepEqual(first.iv, second.iv);
  assert.notDeepEqual(first.ciphertext, second.ciphertext);
  assert.deepEqual(await openPending(structuredClone(first), item), payload(item.key));
  assert.equal(new TextDecoder().decode(first.ciphertext).includes('0991234567'), false);
  await assert.rejects(crypto.subtle.exportKey('raw', first.secretKey), { name: 'InvalidAccessException' });
  await assert.rejects(openPending(first, { ...item, key: 'otro' }), { name: 'DataError' });
  await assert.rejects(openPending(first, { ...item, kind: 'reporte' }), { name: 'DataError' });
  await assert.rejects(openPending(first, { ...item, saved_at: '2026-12-22T12:00:00Z' }), { name: 'DataError' });
});

test('guardar requiere permiso explícito y nunca sobrescribe una clave existente', async () => {
  const db = memoryDatabase();
  await assert.rejects(insertPending('ayuda', 'nuevo', payload('nuevo'), false), { name: 'NotAllowedError' });
  assert.deepEqual(db.rows(), []);
  await insertPending('ayuda', 'nuevo', payload('nuevo'), true);
  const stored = db.rows()[0];
  assert.equal(stored.payload, undefined);
  assert.ok(stored.sealed);
  await assert.rejects(insertPending('ayuda', 'nuevo', { ...payload('nuevo'), details: 'cambio' }, true), { name: 'ConstraintError' });
  assert.equal((await readPendingRecord('nuevo')).payload.details, 'Necesito medicina');
});

test('migrar conserva idempotencia, fecha original y comprobantes, sin autorizar otros registros', async () => {
  const receipt: StoredPending = { key: 'recibo', kind: 'ayuda', saved_at, payload: null, sent: { id: 'AE-123', no_photos: true } };
  const db = memoryDatabase([legacy('uno'), legacy('dos'), receipt]);
  const snapshot = await pendingSnapshot();
  assert.equal(snapshot.storageError, false);
  assert.equal(snapshot.items.length, 3);
  assert.equal(snapshot.items.find((item) => item.key === 'uno')?.needsConsent, true);
  assert.equal(JSON.stringify(snapshot.items).includes('Necesito medicina'), false);
  assert.equal(JSON.stringify(db.rows()).includes('Necesito medicina'), false);
  const migrated = await readPendingRecord('uno');
  assert.equal(migrated.payload.idempotency_key, 'uno');
  assert.equal(migrated.payload.written_at, saved_at);
  assert.deepEqual(snapshot.items.find((item) => item.key === 'recibo')?.sent, receipt.sent);
  await consentPending('uno');
  const items = (await pendingSnapshot()).items;
  assert.equal(items.find((item) => item.key === 'uno')?.needsConsent, undefined);
  assert.equal(items.find((item) => item.key === 'dos')?.needsConsent, true);
});

test('contenido vence a las 24 horas y avisos y comprobantes se borran a las 48 incluso sin conexión', async () => {
  const db = memoryDatabase([legacy('vence'), { key: 'recibo', kind: 'ayuda', saved_at, sent: { id: 'AE-123', no_photos: false } }]);
  await pendingSnapshot();
  Date.now = () => fixed + 24 * 60 * 60 * 1000;
  const expired = await pendingSnapshot();
  assert.equal(expired.items.find((item) => item.key === 'vence')?.expired, true);
  assert.ok(expired.items.find((item) => item.key === 'recibo')?.sent);
  assert.equal(db.rows().find((item) => item.key === 'vence')?.sealed, undefined);
  await assert.rejects(readPendingRecord('vence'), { name: 'DataError' });
  await assert.rejects(consentPending('vence'), { name: 'DataError' });
  Date.now = () => fixed + 48 * 60 * 60 * 1000;
  assert.deepEqual((await pendingSnapshot()).items, []);
  assert.deepEqual(db.rows(), []);
});

test('si se cancela durante el cifrado no reaparece el envío', async () => {
  const db = memoryDatabase();
  const save = insertPending('ayuda', 'cifrando', payload('cifrando'), true);
  await deletePending('cifrando');
  await assert.rejects(save, { name: 'AbortError' });
  assert.deepEqual(db.rows(), []);
});

test('borrado concurrente impide restaurar un registro o pisar su reemplazo con un resultado antiguo', async () => {
  const db = memoryDatabase();
  await insertPending('ayuda', 'cancela', payload('cancela'), true);
  const { item } = await readPendingRecord('cancela');
  await deletePending('cancela');
  assert.equal(await changePending(item, { ...item, sent: { id: 'AE-123', no_photos: false } }), false);
  assert.deepEqual(db.rows(), []);
  await insertPending('ayuda', 'cancela', { ...payload('cancela'), details: 'reemplazo' }, true);
  assert.equal(await changePending(item, { ...item, error: 'viejo' }), false);
  assert.equal((await readPendingRecord('cancela')).payload.details, 'reemplazo');
});

test('una migración que termina después de borrar no vuelve a crear el registro', async () => {
  const db = memoryDatabase([legacy('migracion')]);
  const migrating = pendingSnapshot();
  await deletePending('migracion');
  await migrating;
  assert.deepEqual(db.rows(), []);
});

test('corrupción se muestra ilegible y se puede borrar sin exponer datos', async () => {
  const db = memoryDatabase();
  await insertPending('ayuda', 'roto', payload('roto'), true);
  const { item } = await readPendingRecord('roto');
  const corrupt = { ...item, sealed: { ...item.sealed!, ciphertext: new ArrayBuffer(0) } };
  await changePending(item, corrupt);
  await assert.rejects(readPendingRecord('roto'), { name: 'DataError' });
  const snapshot = await pendingSnapshot();
  assert.equal(snapshot.items[0].unreadable, true);
  assert.equal(db.rows()[0].sealed, undefined);
  await deletePending('roto');
  assert.deepEqual((await pendingSnapshot()).items, []);
});

test('almacenamiento bloqueado falla pronto y cierra una apertura que llegue tarde', async () => {
  let closed = false;
  const request: any = {};
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: { open() { queueMicrotask(() => request.onblocked()); return request; } },
  });
  await assert.rejects(pendingSnapshot(), { name: 'InvalidStateError' });
  request.result = { close() { closed = true; } };
  request.onsuccess();
  assert.equal(closed, true);
});

test('sin criptografía una migración fallida sigue visible y borrable, y el plazo aún elimina el contenido', async () => {
  const db = memoryDatabase([legacy('sin-cifrado'), legacy('vence-sin-cifrado')]);
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
  const snapshot = await pendingSnapshot();
  assert.equal(snapshot.storageError, true);
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.items[0].unreadable, true);
  assert.equal(JSON.stringify(snapshot.items).includes('Necesito medicina'), false);
  assert.equal(db.rows()[0].payload?.details, 'Necesito medicina');
  await deletePending('sin-cifrado');
  Date.now = () => fixed + 24 * 60 * 60 * 1000;
  const expired = await pendingSnapshot();
  assert.equal(expired.items[0].expired, true);
  assert.equal(db.rows()[0].payload, undefined);
});

test('enviar ahora no transmite registros antiguos; autorizar solo transmite el elegido', async () => {
  const db = memoryDatabase([legacy('uno'), legacy('dos')]);
  const requests = network();
  await sendPending();
  assert.equal(requests.length, 0);
  await authorizePending('uno');
  assert.deepEqual(requests.map((body) => body.idempotency_key), ['uno']);
  const snapshot = await pendingSnapshot();
  assert.equal(snapshot.items.find((item) => item.key === 'uno')?.sent?.id, 'AE-123');
  assert.equal(snapshot.items.find((item) => item.key === 'dos')?.needsConsent, true);
  const sent = db.rows().find((item) => item.key === 'uno')!;
  assert.equal(sent.sealed, undefined);
  assert.equal(sent.payload, undefined);
});

test('guardar inicia el plazo hoy y reintentar conserva la clave y written_at original', async () => {
  const db = memoryDatabase();
  const written_at = new Date(fixed - 2 * 60 * 60 * 1000).toISOString();
  await savePending('ayuda', 'reintento', { ...payload('reintento'), written_at }, true);
  assert.equal(db.rows()[0].saved_at, saved_at);
  assert.equal((await readPendingRecord('reintento')).payload.written_at, written_at);
  let attempt = 0;
  const requests = network((xhr) => {
    if (++attempt === 1) xhr.respond(503, { error: 'eco privado del servidor' });
    else xhr.respond(200, { id: 'AE-123', photos_saved: 0 });
  });
  await sendPending();
  assert.equal((await pendingSnapshot()).items[0].error, undefined);
  await sendPending();
  assert.deepEqual(requests.map((body) => [body.idempotency_key, body.written_at]), [
    ['reintento', written_at], ['reintento', written_at],
  ]);
  assert.deepEqual((await pendingSnapshot()).items[0].sent, { id: 'AE-123', no_photos: true });
});

test('un rechazo conserva el contenido para corregir y solo persiste un aviso neutro', async () => {
  const db = memoryDatabase();
  await savePending('ayuda', 'rechazado', payload('rechazado'), true);
  network((xhr) => xhr.respond(400, { error: 'No es válido el teléfono 0991234567' }));
  await sendPending();
  const item = (await pendingSnapshot()).items[0];
  assert.equal(item.error, 'No se pudo enviar. Revisa los datos antes de volver a intentarlo.');
  assert.equal(db.rows()[0].error?.includes('0991234567'), false);
  assert.equal((await readPendingRecord('rechazado')).payload.phone, '0991234567');
});

test('cancelar mientras hay una petición en curso no restaura el registro al llegar la respuesta', async () => {
  const db = memoryDatabase();
  await savePending('ayuda', 'en-curso', payload('en-curso'), true);
  let respond: () => void;
  let started: () => void;
  const sent = new Promise<void>((resolve) => { started = resolve; });
  network((xhr) => { respond = () => xhr.respond(200, { id: 'AE-123' }); started(); });
  const sending = sendPending();
  await sent;
  await removePending('en-curso');
  respond!();
  await sending;
  assert.deepEqual(db.rows(), []);
});

test('no inicia una petición cuando el contenido acaba de vencer', async () => {
  memoryDatabase([legacy('vencido')]);
  await pendingSnapshot();
  Date.now = () => fixed + 24 * 60 * 60 * 1000;
  const requests = network();
  await sendPending();
  assert.deepEqual(requests, []);
  assert.equal((await pendingSnapshot()).items[0].expired, true);
});

test('la confirmación en curso puede llegar después de vencer sin restaurar datos ni avisos borrados', async () => {
  for (const borrar of [false, true]) {
    const db = memoryDatabase();
    Date.now = () => fixed;
    await savePending('ayuda', 'en-vuelo', payload('en-vuelo'), true);
    Date.now = () => fixed + 86_400_000 - 10_000;
    let respond!: () => void;
    let started!: () => void;
    const sent = new Promise<void>((resolve) => { started = resolve; });
    const requests = network((xhr) => { respond = () => xhr.respond(200, { id: 'AE-123', photos_saved: 1 }); started(); });
    const sending = sendPending();
    await sent;
    Date.now = () => fixed + 86_400_000;
    assert.equal((await pendingSnapshot()).items[0].expired, true);
    assert.equal(db.rows()[0].sealed, undefined);
    if (borrar) await removePending('en-vuelo');
    respond();
    await sending;
    assert.equal(requests.length, 1);
    if (borrar) assert.deepEqual(db.rows(), []);
    else {
      assert.equal(db.rows()[0].sent?.id, 'AE-123');
      assert.equal(db.rows()[0].expired, undefined);
      assert.equal(db.rows()[0].sealed, undefined);
    }
  }
});
