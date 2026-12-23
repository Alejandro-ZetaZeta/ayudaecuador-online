import { useEffect, useState } from 'react';
import type { QuickReportKind } from '../types/quickReports';
import { SendError, sendReport } from './submit';

/** Pedido que no se pudo enviar. Espera en este teléfono, con sus fotos, hasta que haya señal. */
export interface PendingReport {
  key: string;
  kind: QuickReportKind;
  saved_at: string;
  /** Se borra en cuanto el servidor lo recibe: después solo queda el código. */
  payload: Record<string, unknown> | null;
  sent?: { id: string; no_photos: boolean; tracking_enabled?: boolean };
  /** El servidor lo rechazó: repetirlo igual no sirve. */
  error?: string;
}

const CHANGED = 'ayudaec-pendientes';
const RETRY_MS = 30_000;

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('ayudaec-pendientes', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('pedidos', { keyPath: 'key' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('pedidos', mode);
      const req = run(tx.objectStore('pedidos'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

const list = () => store<PendingReport[]>('readonly', (s) => s.getAll());
const changed = () => window.dispatchEvent(new Event(CHANGED));

async function put(item: PendingReport): Promise<void> {
  await store('readwrite', (s) => s.put(item));
  changed();
}

export async function removePending(key: string): Promise<void> {
  await store('readwrite', (s) => s.delete(key));
  changed();
}

export async function savePending(kind: QuickReportKind, key: string, payload: Record<string, unknown>): Promise<void> {
  const saved_at = new Date().toISOString();
  await put({ key, kind, saved_at, payload: { ...payload, written_at: saved_at } });
}

let sending = false;
/** Envía lo que espera. Repetir es seguro: el servidor reconoce la clave y no lo duplica. */
export async function sendPending(): Promise<void> {
  if (sending) return;
  sending = true;
  changed();
  try {
    for (const item of await list()) {
      if (!item.payload || item.error) continue;
      try {
        const res = await sendReport(item.payload, () => {});
        const photos = Array.isArray(item.payload.photos) ? item.payload.photos.length : 0;
        const sent = { id: res.id, no_photos: photos > 0 && res.photos_saved === 0, tracking_enabled: res.tracking_enabled };
        await put({ ...item, payload: null, sent });
      } catch (err) {
        if (!(err instanceof SendError) || err.retry) continue;
        await put({ ...item, error: err.message });
      }
    }
  } catch {
    /* sin almacenamiento no hay nada que enviar */
  } finally {
    sending = false;
    changed();
  }
}

export function usePending() {
  const [state, setState] = useState({ items: [] as PendingReport[], sending: false, loaded: false });
  useEffect(() => {
    let alive = true;
    const read = () => list().then((items) => alive && setState({ items, sending, loaded: true }), () => {});
    const retry = () => {
      if (!document.hidden && navigator.onLine) void list().then((items) => { if (items.some((i) => i.payload && !i.error)) void sendPending(); }, () => {});
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    const timer = window.setInterval(retry, RETRY_MS);
    void read();
    retry();
    return () => {
      alive = false;
      window.removeEventListener(CHANGED, read);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
      window.clearInterval(timer);
    };
  }, []);
  return state;
}
