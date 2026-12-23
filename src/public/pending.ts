import { useEffect, useState } from 'react';
import type { QuickReportKind } from '../types/quickReports';
import { SendError, sendReport } from './submit';
import {
  changePending, consentPending, deletePending, insertPending, pendingMetadata,
  pendingSnapshot, readPendingRecord, REJECTED, type PendingReport,
} from './pendingStorage';

export type { PendingReport } from './pendingStorage';

const CHANGED = 'ayudaec-pendientes';
const RETRY_MS = 30_000;
const changed = () => window.dispatchEvent(new Event(CHANGED));
let sending = false;
let storageError = false;
let active: Promise<void> | undefined;

function storageFailed(): void { storageError = true; changed(); }

export async function removePending(key: string): Promise<void> {
  try { await deletePending(key); storageError = false; changed(); }
  catch (error) { storageFailed(); throw error; }
}

export async function savePending(kind: QuickReportKind, key: string, payload: Record<string, unknown>, authorized: boolean): Promise<void> {
  try { await insertPending(kind, key, payload, authorized); storageError = false; changed(); }
  catch (error) { storageFailed(); throw error; }
}

export async function readPending(key: string): Promise<Record<string, unknown>> {
  try { return (await readPendingRecord(key)).payload; }
  catch (error) { changed(); throw error; }
}

async function sendSelection(keys?: string[]): Promise<void> {
  const snapshot = await pendingSnapshot();
  storageError = snapshot.storageError;
  for (const metadata of snapshot.items) {
    if ((keys && !keys.includes(metadata.key)) || metadata.sent || metadata.expired || metadata.unreadable || metadata.needsConsent || metadata.error) continue;
    let ready: Awaited<ReturnType<typeof readPendingRecord>>;
    try { ready = await readPendingRecord(metadata.key); }
    catch (error) {
      if (error instanceof DOMException && error.name === 'DataError') continue;
      throw error;
    }
    if (ready.item.needsConsent || ready.item.error) continue;
    const { item, payload } = ready;
    try {
      const result = await sendReport(payload, () => {});
      const photos = Array.isArray(payload.photos) ? payload.photos.length : 0;
      await changePending(item, {
        ...pendingMetadata(item),
        sent: { id: result.id, no_photos: photos > 0 && result.photos_saved === 0 },
      });
    } catch (error) {
      if (!(error instanceof SendError)) throw error;
      if (!error.retry) await changePending(item, { ...item, error: REJECTED });
    }
  }
}

function startSending(keys?: string[]): Promise<void> {
  if (active) return active.then(() => startSending(keys));
  sending = true;
  changed();
  active = sendSelection(keys).catch((error) => { storageFailed(); throw error; }).finally(() => {
    active = undefined;
    sending = false;
    changed();
  });
  return active;
}

/** Reintenta solo los registros cuya conservación y envío fueron autorizados. */
export function sendPending(): Promise<void> {
  return active ?? startSending();
}

/** La autorización de un registro antiguo nunca autoriza los demás. */
export async function authorizePending(key: string): Promise<void> {
  try {
    await consentPending(key);
    changed();
    await startSending([key]);
  } catch (error) { storageFailed(); throw error; }
}

interface PendingState {
  items: PendingReport[];
  sending: boolean;
  storageError: boolean;
  loaded: boolean;
}

export function usePending(): PendingState {
  const [state, setState] = useState<PendingState>({ items: [], sending: false, storageError: false, loaded: false });
  useEffect(() => {
    let alive = true;
    let reading = 0;
    const read = async () => {
      const request = ++reading;
      try {
        const snapshot = await pendingSnapshot();
        if (alive && request === reading) {
          setState({ items: snapshot.items, sending, storageError: storageError || snapshot.storageError, loaded: true });
        }
        return snapshot.items;
      } catch {
        if (alive && request === reading) setState((current) => ({ ...current, sending, storageError: true, loaded: true }));
        return [];
      }
    };
    const retry = () => {
      void read().then((items) => {
        if (alive && !document.hidden && navigator.onLine && items.some((item) => !item.sent && !item.expired && !item.unreadable && !item.needsConsent && !item.error)) {
          void sendPending().catch(() => {});
        }
      });
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    const timer = window.setInterval(retry, RETRY_MS);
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
