import type { QuickReportKind } from '../types/quickReports';
import { newKey } from './submit';

export interface PendingReport {
  key: string;
  kind: QuickReportKind;
  saved_at: string;
  sent?: { id: string; no_photos: boolean };
  error?: string;
  expired?: boolean;
  unreadable?: boolean;
  needsConsent?: boolean;
}

export interface SealedPending {
  secretKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

export interface StoredPending extends PendingReport {
  token?: string;
  expiredFrom?: string;
  sealed?: SealedPending;
  /** Solo existe en registros de la versión anterior, hasta su migración. */
  payload?: Record<string, unknown> | null;
}

const CONTENT_MS = 24 * 60 * 60 * 1000;
const NOTICE_MS = 48 * 60 * 60 * 1000;
const STORAGE_MS = 10_000;
export const REJECTED = 'No se pudo enviar. Revisa los datos antes de volver a intentarlo.';
const unavailable = () => new DOMException('No se pudo usar el almacenamiento de este teléfono.', 'InvalidStateError');
const unreadable = () => new DOMException('No se pudo leer el envío guardado.', 'DataError');
const identity = (item: PendingReport) => new TextEncoder().encode(JSON.stringify([item.key, item.kind, item.saved_at]));

function validPayload(value: unknown, item: PendingReport): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  return typeof item.key === 'string' && item.key.length > 0 && item.key.length <= 80
    && (item.kind === 'ayuda' || item.kind === 'reporte')
    && payload.idempotency_key === item.key && payload.kind === item.kind
    && typeof payload.written_at === 'string' && Number.isFinite(Date.parse(payload.written_at));
}

export async function sealPending(payload: Record<string, unknown>, item: PendingReport): Promise<SealedPending> {
  if (!validPayload(payload, item)) throw unreadable();
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const secretKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: identity(item) }, secretKey, bytes);
  return { secretKey, iv, ciphertext };
}

export async function openPending(sealed: SealedPending, item: PendingReport): Promise<Record<string, unknown>> {
  if (!globalThis.crypto?.subtle) throw unavailable();
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv, additionalData: identity(item) }, sealed.secretKey, sealed.ciphertext,
    );
    const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!validPayload(payload, item)) throw unreadable();
    return payload;
  } catch {
    throw unreadable();
  }
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(unavailable()); return; }
    let done = false;
    const timer = setTimeout(() => { done = true; reject(unavailable()); }, STORAGE_MS);
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open('ayudaec-pendientes', 2); }
    catch (error) { clearTimeout(timer); reject(error); return; }
    const fail = () => { done = true; clearTimeout(timer); reject(request.error ?? unavailable()); };
    request.onerror = fail;
    request.onblocked = () => { done = true; clearTimeout(timer); reject(unavailable()); };
    request.onupgradeneeded = () => {
      if (done) { request.transaction?.abort(); return; }
      if (!request.result.objectStoreNames.contains('pedidos')) request.result.createObjectStore('pedidos', { keyPath: 'key' });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (done) db.close();
      else { done = true; db.onversionchange = () => db.close(); resolve(db); }
    };
  });
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void) => void): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction('pedidos', mode); }
    catch (error) { db.close(); reject(error); return; }
    let value: T;
    let failure: unknown;
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { tx.abort(); } catch { /* La transacción ya pudo terminar. */ }
      db.close();
      reject(unavailable());
    }, STORAGE_MS);
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      db.close();
      if (done) return;
      done = true;
      if (error) reject(error);
      else resolve(value);
    };
    tx.oncomplete = () => finish();
    tx.onabort = () => finish(failure ?? tx.error ?? unavailable());
    try { run(tx.objectStore('pedidos'), (result) => { value = result; }); }
    catch (error) { failure = error; tx.abort(); }
  });
}

const rows = () => transaction<StoredPending[]>('readonly', (store, done) => {
  const request = store.getAll();
  request.onsuccess = () => done(request.result);
});
const get = (key: string) => transaction<StoredPending | undefined>('readonly', (store, done) => {
  const request = store.get(key);
  request.onsuccess = () => done(request.result);
});

function same(current: StoredPending, expected: StoredPending): boolean {
  if (expected.token) return current.token === expected.token;
  return !current.token && JSON.stringify(current) === JSON.stringify(expected);
}

/** La comprobación y el cambio comparten transacción: borrar nunca vuelve a crear el registro. */
export function changePending(expected: StoredPending, next: StoredPending | null): Promise<boolean> {
  const token = next ? newKey() : undefined;
  return transaction('readwrite', (store, done) => {
    const request = store.get(expected.key);
    request.onsuccess = () => {
      const current: StoredPending | undefined = request.result;
      // Un envío iniciado antes de vencer aún puede recibir su código, sin recuperar el contenido.
      const lateReceipt = next?.sent && current?.expired && expected.token && current.expiredFrom === expected.token;
      if (!current || (!lateReceipt && !same(current, expected))) { done(false); return; }
      if (next) store.put({ ...next, token });
      else store.delete(expected.key);
      done(true);
    };
  });
}

export function pendingMetadata(item: StoredPending): PendingReport {
  return {
    key: item.key, kind: item.kind, saved_at: item.saved_at,
    ...(item.sent ? { sent: { id: item.sent.id, no_photos: item.sent.no_photos } } : {}),
    ...(item.error ? { error: REJECTED } : {}),
    ...(item.expired ? { expired: true } : {}),
    ...(item.unreadable ? { unreadable: true } : {}),
    ...(item.needsConsent || item.payload ? { needsConsent: true } : {}),
  };
}

async function maintain(item: StoredPending): Promise<void> {
  const age = Date.now() - Date.parse(item.saved_at);
  if (age >= NOTICE_MS) { await changePending(item, null); return; }
  if (!Number.isFinite(age) || age >= CONTENT_MS) {
    if (item.sealed || item.payload || !Number.isFinite(age)) {
      const metadata = pendingMetadata(item);
      await changePending(item, {
        ...metadata, saved_at: Number.isFinite(age) ? item.saved_at : new Date(Date.now()).toISOString(),
        ...(item.sent ? {} : { expired: true, expiredFrom: item.token }), needsConsent: false,
      });
    }
    return;
  }
  if (item.sent) {
    if (item.payload || item.sealed || item.error) {
      const { error: _error, needsConsent: _consent, ...metadata } = pendingMetadata(item);
      await changePending(item, metadata);
    }
    return;
  }
  if (item.payload) {
    const payload = { ...item.payload, written_at: validWrittenAt(item.payload.written_at) ?? item.saved_at };
    const sealed = await sealPending(payload, item);
    await changePending(item, { ...pendingMetadata(item), needsConsent: true, sealed });
    return;
  }
  if (!item.expired && !item.unreadable && !item.sealed) {
    await changePending(item, { ...pendingMetadata(item), unreadable: true });
  }
}

const validWrittenAt = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;

export async function pendingSnapshot(): Promise<{ items: PendingReport[]; storageError: boolean }> {
  let storageError = false;
  const failed = new Set<string>();
  for (const item of await rows()) {
    try { await maintain(item); }
    catch { storageError = true; failed.add(item.key); }
  }
  return {
    items: (await rows()).map((item) => ({ ...pendingMetadata(item), ...(failed.has(item.key) ? { unreadable: true } : {}) })),
    storageError,
  };
}

const saving = new Map<string, symbol>();

export async function insertPending(kind: QuickReportKind, key: string, payload: Record<string, unknown>, authorized: boolean): Promise<void> {
  if (authorized !== true) throw new DOMException('Autoriza guardar este envío en el teléfono.', 'NotAllowedError');
  if (saving.has(key)) throw new DOMException('Este envío ya se está guardando.', 'ConstraintError');
  const started = Symbol();
  saving.set(key, started);
  try {
    const saved_at = new Date(Date.now()).toISOString();
    const item: StoredPending = { key, kind, saved_at, token: newKey() };
    const sealed = await sealPending({ ...payload, written_at: validWrittenAt(payload.written_at) ?? saved_at }, item);
    await transaction<void>('readwrite', (store, done) => {
      if (saving.get(key) !== started) throw new DOMException('Se canceló el envío.', 'AbortError');
      store.add({ ...item, sealed });
      done(undefined);
    });
  } finally {
    if (saving.get(key) === started) saving.delete(key);
  }
}

export async function deletePending(key: string): Promise<void> {
  saving.delete(key);
  await transaction<void>('readwrite', (store, done) => { store.delete(key); done(undefined); });
}

export async function readPendingRecord(key: string): Promise<{ item: StoredPending; payload: Record<string, unknown> }> {
  let item = await get(key);
  if (!item) throw unreadable();
  await maintain(item);
  item = await get(key);
  if (!item || item.sent || item.expired || item.unreadable || !item.sealed) throw unreadable();
  let payload: Record<string, unknown>;
  try { payload = await openPending(item.sealed, item); }
  catch (error) {
    if (error instanceof DOMException && error.name === 'DataError') {
      await changePending(item, { ...pendingMetadata(item), unreadable: true });
    }
    throw error;
  }
  const current = await get(key);
  if (!current || !same(current, item) || Date.now() - Date.parse(item.saved_at) >= CONTENT_MS) throw unreadable();
  return { item, payload };
}

export async function consentPending(key: string): Promise<void> {
  const { item } = await readPendingRecord(key);
  const { error: _error, unreadable: _unreadable, needsConsent: _consent, ...next } = item;
  if (!await changePending(item, next)) throw new DOMException('El envío ya cambió o se borró.', 'AbortError');
}
