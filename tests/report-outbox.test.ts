import assert from 'node:assert/strict';
import test from 'node:test';
import { createReportOutbox } from '../src/public/reportOutbox.ts';
import { MAX_AGE_MS, type OutboxItem, type ReportPayload, type ReportStore } from '../src/public/reportOutboxTypes.ts';

function payload(key = 'prueba-1'): ReportPayload {
  return { kind: 'ayuda', topic: 'agua_comida', province: 'Manabí', place: 'Lugar de prueba',
    details: 'Detalle privado de prueba', phone: '0990000000', photos: ['foto-de-prueba'],
    lopdp_consent_accepted: true, idempotency_key: key };
}

class MemoryStore implements ReportStore {
  items = new Map<string, OutboxItem>();
  payloads = new Map<string, ReportPayload>();
  failList = false;
  failInsert = false;
  failChange = false;
  readError?: Error;
  async insert(value: ReportPayload, now: number) {
    if (this.failInsert) throw new DOMException('quota', 'QuotaExceededError');
    if (this.items.has(value.idempotency_key)) throw new DOMException('duplicate', 'ConstraintError');
    this.items.set(value.idempotency_key, { key: value.idempotency_key, kind: value.kind, createdAt: now,
      attempts: 0, status: 'pending', retryAt: 0 });
    this.payloads.set(value.idempotency_key, structuredClone(value));
  }
  async list() {
    if (this.failList) throw new DOMException('storage', 'UnknownError');
    return structuredClone([...this.items.values()]);
  }
  async read(key: string) {
    if (this.readError) throw this.readError;
    const value = this.payloads.get(key);
    if (!value) throw new DOMException('unreadable', 'DataError');
    return structuredClone(value);
  }
  async change(key: string, update: (item: OutboxItem) => OutboxItem | null | undefined) {
    if (this.failChange) throw new DOMException('storage', 'UnknownError');
    const current = this.items.get(key);
    if (!current) return undefined;
    const next = update(structuredClone(current));
    if (next === undefined) return undefined;
    if (next === null) { this.items.delete(key); this.payloads.delete(key); return null; }
    this.items.set(key, structuredClone(next));
    if (next.status === 'sent' || next.status === 'expired') this.payloads.delete(key);
    return structuredClone(next);
  }
}

const confirmed = (id = 'REC-1', photos = 1) => new Response(JSON.stringify({ id, photos_saved: photos }), { status: 201 });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise<void>(resolve => setImmediate(resolve)); };

function setup(store = new MemoryStore(), request: typeof fetch = async () => confirmed(), createChannel?: () => BroadcastChannel) {
  let time = 1_000_000;
  let connected = false;
  let serial = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const events = new EventTarget();
  const outbox = createReportOutbox({ store, fetch: request, now: () => time, online: () => connected, events, createChannel,
    setTimer: (callback, delay) => {
      const id = ++serial;
      timers.set(id, { at: time + delay, callback });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: id => { timers.delete(id as unknown as number); },
  });
  return { store, outbox, events,
    get time() { return time; },
    connect(value = true) { connected = value; events.dispatchEvent(new Event(value ? 'online' : 'offline')); },
    async advance(ms: number) {
      time += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= time) { timers.delete(id); timer.callback(); }
      await settle();
    },
    get delays() { return [...timers.values()].map(timer => timer.at - time); },
  };
}

test('guarda sin conexión, vuelve al abrir y conserva clave y privacidad del envío', async t => {
  const store = new MemoryStore();
  const first = setup(store);
  const stop = first.outbox.subscribe(() => {});
  await first.outbox.enqueue(payload());
  await settle();
  assert.equal(first.outbox.getSnapshot().items[0].status, 'pending');
  assert.doesNotMatch(JSON.stringify(first.outbox.getSnapshot()), /Detalle privado|0990000000|foto-de-prueba/);
  stop();
  const requests: { url: unknown; options?: RequestInit }[] = [];
  const reopened = setup(store, async (url, options) => { requests.push({ url, options }); return confirmed(); });
  reopened.connect();
  t.after(reopened.outbox.subscribe(() => {}));
  await settle();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/v1/quick-reports');
  assert.equal(requests[0].options?.credentials, 'omit');
  assert.equal(requests[0].options?.redirect, 'error');
  assert.deepEqual(JSON.parse(requests[0].options?.body as string), payload());
  assert.deepEqual(reopened.outbox.getSnapshot().items[0].receipt, { id: 'REC-1', noPhotos: false });
  assert.equal(store.payloads.size, 0);
});

test('dos pestañas que se reconectan coordinan un solo envío y conservan el comprobante', async t => {
  const store = new MemoryStore();
  let release!: (response: Response) => void;
  let calls = 0;
  const request: typeof fetch = () => { calls++; return new Promise(resolve => { release = resolve; }); };
  const a = setup(store, request);
  const b = setup(store, request);
  await a.outbox.enqueue(payload());
  t.after(a.outbox.subscribe(() => {}));
  t.after(b.outbox.subscribe(() => {}));
  a.connect(); b.connect();
  await settle();
  a.events.dispatchEvent(new Event('pageshow'));
  b.events.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(calls, 1);
  assert.equal(await b.outbox.remove('prueba-1'), false);
  release(confirmed());
  await settle();
  b.events.dispatchEvent(new Event('focus'));
  await settle();
  assert.equal(await b.outbox.remove('prueba-1', 'pending'), false);
  assert.equal(b.outbox.getSnapshot().items[0].status, 'sent');
  assert.equal(await b.outbox.remove('prueba-1', 'sent'), true);
  assert.equal(store.items.size, 0);
  assert.equal(calls, 1);
});

test('cancelar un pendiente evita enviarlo incluso al reconectar', async t => {
  let calls = 0;
  const h = setup(undefined, async () => { calls++; return confirmed(); });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload());
  assert.equal(await h.outbox.remove('prueba-1'), true);
  h.connect();
  await settle();
  assert.equal(calls, 0);
  assert.deepEqual(h.outbox.getSnapshot().items, []);
});

test('al interrumpirse un envío se puede cancelar sin conexión tras la espera', async t => {
  const h = setup();
  await h.store.insert(payload(), h.time);
  await h.store.change('prueba-1', item => ({ ...item, status: 'sending', attempts: 1, retryAt: h.time + 1000 }));
  t.after(h.outbox.subscribe(() => {}));
  await settle();
  assert.equal(await h.outbox.remove('prueba-1'), false);
  await h.advance(1000);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'pending');
  assert.equal(await h.outbox.remove('prueba-1'), true);
});

test('errores transitorios esperan antes de reintentar la misma clave y respetan Retry-After', async t => {
  const keys: string[] = [];
  const h = setup(undefined, async (_, options) => {
    keys.push(JSON.parse(options?.body as string).idempotency_key);
    if (keys.length === 1) throw new TypeError('network');
    if (keys.length === 2) return new Response('', { status: 429, headers: { 'Retry-After': '60' } });
    return confirmed();
  });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload());
  h.connect();
  await settle();
  assert.equal(h.outbox.getSnapshot().items[0].error, 'network');
  h.events.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(keys.length, 1);
  await h.advance(5000);
  assert.equal(h.outbox.getSnapshot().items[0].error, 'busy');
  await h.advance(59_999);
  assert.equal(keys.length, 2);
  await h.advance(1);
  assert.deepEqual(keys, ['prueba-1', 'prueba-1', 'prueba-1']);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sent');
});

test('la espera máxima cancela una petición colgada y permite reintentar', async t => {
  let signal: AbortSignal | undefined;
  let calls = 0;
  const h = setup(undefined, async (_, options) => {
    calls++;
    signal = options?.signal as AbortSignal;
    if (calls === 1) return new Promise<Response>(() => {});
    return confirmed();
  });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload()); h.connect(); await settle();
  await h.advance(120_000);
  assert.equal(signal?.aborted, true);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'pending');
  await h.advance(5000);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sent');
});

test('rechazos y respuestas ilegibles requieren acción explícita, y las fotos rechazadas quedan visibles', async t => {
  for (const response of [new Response('', { status: 422 }), new Response('<html>', { status: 200 }),
    new Response(JSON.stringify({ id: 'REC-1' }), { status: 200 })]) {
    let calls = 0;
    const h = setup(undefined, async () => ++calls === 1 ? response : confirmed('REC-1', 0));
    t.after(h.outbox.subscribe(() => {}));
    await h.outbox.enqueue(payload()); h.connect(); await settle();
    assert.equal(h.outbox.getSnapshot().items[0].status, 'failed');
    assert.equal(h.outbox.getSnapshot().items[0].error, response.status === 422 ? 'rejected' : 'unconfirmed');
    await h.advance(60_000);
    assert.equal(calls, 1);
    await h.outbox.retry('prueba-1'); await settle();
    assert.deepEqual(h.outbox.getSnapshot().items[0].receipt, { id: 'REC-1', noPhotos: true });
  }
});

test('un registro corrupto no se envía; una falla de almacenamiento conserva recuperación', async t => {
  let calls = 0;
  const h = setup(undefined, async () => { calls++; return confirmed(); });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload());
  h.store.readError = new DOMException('content', 'DataError');
  h.connect(); await settle();
  assert.equal(h.outbox.getSnapshot().items[0].error, 'unreadable');
  assert.equal(calls, 0);
  h.store.readError = new DOMException('storage', 'UnknownError');
  await h.outbox.retry('prueba-1'); await settle();
  assert.equal(h.outbox.getSnapshot().storageError, true);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sending');
  assert.ok(h.delays.every(delay => delay > 0));
  h.store.readError = undefined;
  await h.advance(150_000);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sent');
});

test('24 horas descartan pendientes y 48 horas eliminan sus marcadores', async t => {
  let calls = 0;
  const h = setup(undefined, async () => { calls++; return confirmed(); });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload()); await settle();
  await h.advance(MAX_AGE_MS);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'expired');
  assert.equal(h.store.payloads.size, 0);
  h.connect(); await settle();
  assert.equal(calls, 0);
  await h.advance(MAX_AGE_MS);
  assert.deepEqual(h.outbox.getSnapshot().items, []);
});

test('un envío que ya estaba en curso al vencer conserva el recibo', async t => {
  let release!: (response: Response) => void;
  const h = setup(undefined, () => new Promise(resolve => { release = resolve; }));
  await h.outbox.enqueue(payload());
  await h.advance(MAX_AGE_MS - 1000);
  t.after(h.outbox.subscribe(() => {}));
  h.connect(); await settle();
  await h.advance(1000);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sending');
  release(confirmed()); await settle();
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sent');
});

test('una lectura tardía no envía datos vencidos ni inicia un intento fuera de plazo', async t => {
  for (const delay of [MAX_AGE_MS, 150_000]) {
    let calls = 0;
    const h = setup(undefined, async () => { calls++; return confirmed(); });
    const read = h.store.read.bind(h.store);
    let release!: () => void;
    let first = true;
    h.store.read = async key => {
      if (first) {
        first = false;
        await new Promise<void>(resolve => { release = resolve; });
      }
      return read(key);
    };
    t.after(h.outbox.subscribe(() => {}));
    await h.outbox.enqueue(payload()); h.connect(); await settle();
    await h.advance(delay);
    h.connect(false);
    release(); await settle();
    assert.equal(calls, 0);
    if (delay === MAX_AGE_MS) assert.equal(h.outbox.getSnapshot().items[0].status, 'expired');
    else {
      await h.advance(0);
      assert.equal(h.outbox.getSnapshot().items[0].status, 'pending');
      h.connect(); await settle();
      assert.equal(calls, 1);
    }
  }
});

test('falla al guardar rechaza; una lectura fallida después de guardar no dice que se perdió', async t => {
  const h = setup();
  h.store.failList = true;
  t.after(h.outbox.subscribe(() => {}));
  await settle();
  assert.equal(h.outbox.getSnapshot().storageError, false);
  h.store.failInsert = true;
  await assert.rejects(h.outbox.enqueue(payload()), { name: 'QuotaExceededError' });
  assert.equal(h.store.items.size, 0);
  assert.equal(h.outbox.getSnapshot().storageError, true);
  h.store.failInsert = false;
  await h.outbox.enqueue(payload()); await settle();
  assert.equal(h.store.items.size, 1);
  h.store.failList = false;
  h.events.dispatchEvent(new Event('pageshow')); await settle();
  assert.equal(h.outbox.getSnapshot().storageError, false);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'pending');
});

test('un fallo al guardar el recibo reintenta con la misma clave y recupera la confirmación', async t => {
  const store = new MemoryStore();
  const keys: string[] = [];
  const h = setup(store, async (_, options) => {
    keys.push(JSON.parse(options?.body as string).idempotency_key);
    if (keys.length === 1) store.failChange = true;
    return confirmed();
  });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload()); h.connect(); await settle();
  assert.equal(h.outbox.getSnapshot().storageError, true);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sending');
  store.failChange = false;
  await h.advance(150_000);
  assert.deepEqual(keys, ['prueba-1', 'prueba-1']);
  assert.equal(h.outbox.getSnapshot().items[0].status, 'sent');
  assert.equal(h.outbox.getSnapshot().storageError, false);
});

test('guardar dos veces no sobrescribe el original y las instantáneas no cambian al leer', async t => {
  const h = setup();
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload()); await settle();
  const before = h.outbox.getSnapshot();
  assert.equal(h.outbox.getSnapshot(), before);
  await h.outbox.enqueue({ ...payload(), details: 'Otro contenido' }); await settle();
  assert.equal(h.outbox.getSnapshot(), before);
  assert.equal((await h.store.read('prueba-1')).details, 'Detalle privado de prueba');
  assert.throws(() => { before.items[0].status = 'sent'; }, TypeError);
  assert.throws(() => { before.items.pop(); }, TypeError);
});

test('la cola procesa cada elemento por separado cuando el anterior falla', async t => {
  const keys: string[] = [];
  const h = setup(undefined, async (_, options) => {
    const key = JSON.parse(options?.body as string).idempotency_key;
    keys.push(key);
    if (key === 'a') return new Response('', { status: 503 });
    return confirmed('REC-2');
  });
  t.after(h.outbox.subscribe(() => {}));
  await h.outbox.enqueue(payload('a'));
  await h.outbox.enqueue(payload('b'));
  h.connect(); await settle();
  assert.deepEqual(keys, ['a', 'b']);
  assert.deepEqual(h.outbox.getSnapshot().items.map(item => item.status), ['pending', 'sent']);
});

test('al reabrir vuelve a consultar los pendientes tras un fallo temporal de lectura', async t => {
  const store = new MemoryStore();
  const h = setup(store, undefined, () => new BroadcastChannel('prueba-pendientes'));
  await store.insert(payload(), h.time);
  store.failList = true;
  h.connect();
  t.after(h.outbox.subscribe(() => {}));
  await settle();
  assert.equal(h.outbox.getSnapshot().storageError, false);
  store.failList = false;
  await h.advance(30_000);
  assert.equal(h.outbox.getSnapshot().items[0]?.status, 'sent');
});
