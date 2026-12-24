export interface SealedContent {
  secretKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

const STORAGE_MS = 10_000;
export const storageUnavailable = () => new DOMException('No se pudo usar el almacenamiento de este teléfono.', 'InvalidStateError');

export async function sealContent(value: unknown, identity: Uint8Array<ArrayBuffer>): Promise<SealedContent> {
  if (!globalThis.crypto?.subtle) throw storageUnavailable();
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const secretKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: identity }, secretKey, bytes);
  return { secretKey, iv, ciphertext };
}

export async function openContent(sealed: SealedContent, identity: Uint8Array<ArrayBuffer>): Promise<unknown> {
  if (!globalThis.crypto?.subtle) throw storageUnavailable();
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv, additionalData: identity }, sealed.secretKey, sealed.ciphertext,
  );
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

interface DatabaseShape { name: string; version: number; store: string; keyPath: string }

function database(shape: DatabaseShape): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(storageUnavailable()); return; }
    let done = false;
    const timer = setTimeout(() => { done = true; reject(storageUnavailable()); }, STORAGE_MS);
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open(shape.name, shape.version); }
    catch (error) { clearTimeout(timer); reject(error); return; }
    request.onerror = () => { done = true; clearTimeout(timer); reject(request.error ?? storageUnavailable()); };
    request.onblocked = () => { done = true; clearTimeout(timer); reject(storageUnavailable()); };
    request.onupgradeneeded = () => {
      if (done) { request.transaction?.abort(); return; }
      if (!request.result.objectStoreNames.contains(shape.store)) request.result.createObjectStore(shape.store, { keyPath: shape.keyPath });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (done) db.close();
      else { done = true; db.onversionchange = () => db.close(); resolve(db); }
    };
  });
}

export async function localTransaction<T>(
  shape: DatabaseShape,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, result: (value: T) => void, fail: (error: unknown) => void) => void,
): Promise<T> {
  const db = await database(shape);
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction(shape.store, mode); }
    catch (error) { db.close(); reject(error); return; }
    let value: T;
    let failure: unknown;
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { tx.abort(); } catch { /* La transacción ya pudo terminar. */ }
      db.close();
      reject(storageUnavailable());
    }, STORAGE_MS);
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      db.close();
      if (done) return;
      done = true;
      if (error) reject(error);
      else resolve(value);
    };
    const fail = (error: unknown) => { failure = error; tx.abort(); };
    tx.oncomplete = () => finish();
    tx.onabort = () => finish(failure ?? tx.error ?? storageUnavailable());
    try { run(tx.objectStore(shape.store), (result) => { value = result; }, fail); }
    catch (error) { fail(error); }
  });
}
