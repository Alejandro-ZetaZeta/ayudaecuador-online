import type { OutboxItem, ReportPayload, ReportStore } from './reportOutboxTypes';

const DATABASE = 'ayudaecuador-report-outbox';
const ITEMS = 'items';
const PAYLOADS = 'payloads';
type Identity = Pick<OutboxItem, 'key' | 'kind' | 'createdAt'>;
interface SealedReport {
  key: string;
  secretKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

const unreadable = () => new DOMException('No se pudo leer el envío.', 'DataError');
const additionalData = (item: Identity) => new TextEncoder().encode(JSON.stringify([item.key, item.kind, item.createdAt]));

function validPayload(value: unknown, item: Identity): value is ReportPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as ReportPayload;
  return typeof item.key === 'string' && item.key.length > 0 && item.key.length <= 80
    && payload.idempotency_key === item.key && payload.kind === item.kind
    && (payload.kind === 'ayuda' || payload.kind === 'reporte')
    && (['topic', 'province', 'place', 'details', 'phone'] as const).every((field) => typeof payload[field] === 'string')
    && payload.lopdp_consent_accepted === true
    && Array.isArray(payload.photos) && payload.photos.every((photo) => typeof photo === 'string')
    && (payload.latitude === undefined || typeof payload.latitude === 'number' && Number.isFinite(payload.latitude))
    && (payload.longitude === undefined || typeof payload.longitude === 'number' && Number.isFinite(payload.longitude));
}

export async function sealReport(payload: ReportPayload, item: Identity): Promise<SealedReport> {
  if (!validPayload(payload, item)) throw unreadable();
  const cleartext = new TextEncoder().encode(JSON.stringify(payload));
  const secretKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additionalData(item) }, secretKey, cleartext);
  return { key: item.key, secretKey, iv, ciphertext };
}

export async function openReport(sealed: SealedReport, item: Identity): Promise<ReportPayload> {
  try {
    if (sealed.key !== item.key) throw unreadable();
    const cleartext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv, additionalData: additionalData(item) }, sealed.secretKey, sealed.ciphertext,
    );
    const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(cleartext));
    if (!validPayload(payload, item)) throw unreadable();
    return payload;
  } catch {
    throw unreadable();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new DOMException('El almacenamiento local no está disponible.', 'NotSupportedError'));
      return;
    }
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ITEMS, { keyPath: 'key' });
      request.result.createObjectStore(PAYLOADS, { keyPath: 'key' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new DOMException('El almacenamiento local está ocupado.', 'InvalidStateError'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) db.close();
      else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
  });
}

async function transact<T>(stores: string[], mode: IDBTransactionMode,
  run: (tx: IDBTransaction, done: (result: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    } catch (error) {
      db.close();
      reject(error);
      return;
    }
    let result: T;
    let failure: unknown;
    const fail = (error: unknown) => { failure = error; tx.abort(); };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new DOMException('No se pudo guardar el envío.', 'AbortError')); };
    try { run(tx, (value) => { result = value; }, fail); } catch (error) { fail(error); }
  });
}

function metadata(item: OutboxItem): OutboxItem {
  return {
    key: item.key, kind: item.kind, createdAt: item.createdAt, attempts: item.attempts,
    status: item.status, retryAt: item.retryAt,
    ...(item.error ? { error: item.error } : {}),
    ...(item.receipt ? { receipt: { id: item.receipt.id, noPhotos: item.receipt.noPhotos } } : {}),
  };
}

export const reportStore: ReportStore = {
  async insert(payload, now) {
    const item: OutboxItem = {
      key: payload.idempotency_key, kind: payload.kind, createdAt: now,
      attempts: 0, status: 'pending', retryAt: 0,
    };
    const sealed = await sealReport(payload, item);
    await transact<void>([ITEMS, PAYLOADS], 'readwrite', (tx, done) => {
      tx.objectStore(ITEMS).add(item);
      tx.objectStore(PAYLOADS).add(sealed);
      done(undefined);
    });
  },

  list() {
    return transact<OutboxItem[]>([ITEMS], 'readonly', (tx, done) => {
      const request = tx.objectStore(ITEMS).getAll();
      request.onsuccess = () => done(request.result.map(metadata));
    });
  },

  async read(key) {
    const record = await transact<{ item: OutboxItem; sealed: SealedReport }>([ITEMS, PAYLOADS], 'readonly', (tx, done, fail) => {
      const item = tx.objectStore(ITEMS).get(key);
      item.onsuccess = () => {
        if (!item.result || item.result.status === 'sent' || item.result.status === 'expired') { fail(unreadable()); return; }
        const sealed = tx.objectStore(PAYLOADS).get(key);
        sealed.onsuccess = () => {
          if (!sealed.result) fail(unreadable());
          else done({ item: item.result, sealed: sealed.result });
        };
      };
    });
    return openReport(record.sealed, record.item);
  },

  change(key, update) {
    return transact<OutboxItem | null | undefined>([ITEMS, PAYLOADS], 'readwrite', (tx, done, fail) => {
      const items = tx.objectStore(ITEMS);
      const request = items.get(key);
      request.onsuccess = () => {
        try {
          if (!request.result) { done(undefined); return; }
          const current = metadata(request.result);
          const next = update(metadata(current));
          if (next === undefined) { done(undefined); return; }
          if (next === null) {
            items.delete(key);
            tx.objectStore(PAYLOADS).delete(key);
            done(null);
            return;
          }
          const saved = metadata({ ...next, key: current.key, kind: current.kind, createdAt: current.createdAt });
          items.put(saved);
          if (saved.status === 'sent' || saved.status === 'expired') tx.objectStore(PAYLOADS).delete(key);
          done(saved);
        } catch (error) { fail(error); }
      };
    });
  },
};
