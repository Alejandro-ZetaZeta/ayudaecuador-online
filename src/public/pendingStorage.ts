import type { QuickReportKind } from '../types/quickReports';
import { newKey } from './submit';
import { deleteDraft, getDraftInfo, updateHelpReservation } from './draftStorage';
import { localTransaction, openContent, sealContent, storageUnavailable as unavailable, type SealedContent } from './localStorage';

export const DRAFT_SENT = 'ayudaec-borrador-enviado';
export const PENDING_CHANGED = 'ayudaec-pendientes';
export const notifyPendingChange = () => globalThis.window?.dispatchEvent(new Event(PENDING_CHANGED));

export interface PendingReport {
  key: string;
  kind: QuickReportKind;
  saved_at: string;
  sent?: { id: string; no_photos: boolean; tracking_enabled?: boolean };
  error?: string;
  /** La copia cifrada no se pudo abrir. Se conserva y se vuelve a intentar. */
  unreadable?: boolean;
}

export type SealedPending = SealedContent;

export interface StoredPending extends PendingReport {
  token?: string;
  draftToken?: string;
  cleanupOnly?: true;
  sealed?: SealedPending;
  /** Solo existe en registros de la versión anterior, hasta que se logran cifrar. */
  payload?: Record<string, unknown> | null;
}

export const REJECTED = 'No se pudo enviar. Revisa los datos antes de volver a intentarlo.';
export const TOO_BIG = 'Las fotos pesan demasiado.';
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
  return sealContent(payload, identity(item));
}

export async function openPending(sealed: SealedPending, item: PendingReport): Promise<Record<string, unknown>> {
  if (!globalThis.crypto?.subtle) throw unavailable();
  try {
    const payload = await openContent(sealed, identity(item));
    if (!validPayload(payload, item)) throw unreadable();
    return payload;
  } catch {
    throw unreadable();
  }
}

const shape = { name: 'ayudaec-pendientes', version: 2, store: 'pedidos', keyPath: 'key' };
const transaction = <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void) => void) => localTransaction(shape, mode, run);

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
function updatePending(key: string, update: (current: StoredPending) => StoredPending | null | undefined): Promise<boolean> {
  return transaction('readwrite', (store, done) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const current: StoredPending | undefined = request.result;
      const next = current && update(current);
      if (next === undefined) { done(false); return; }
      if (next) store.put(next);
      else store.delete(key);
      done(true);
    };
  });
}

export function changePending(expected: StoredPending, next: StoredPending | null): Promise<boolean> {
  return updatePending(expected.key, (current) => {
    if (!same(current, expected)) return;
    if (!next) return null;
    const updated = { ...next, token: newKey() };
    if (current.draftToken) updated.draftToken = current.draftToken;
    else delete updated.draftToken;
    return updated;
  });
}

const validDate = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;

export function pendingMetadata(item: StoredPending): PendingReport {
  return {
    key: item.key, kind: item.kind, saved_at: validDate(item.saved_at) ?? new Date().toISOString(),
    ...(item.sent ? { sent: {
      id: item.sent.id, no_photos: item.sent.no_photos,
      ...(item.sent.tracking_enabled === true && { tracking_enabled: true }),
    } } : {}),
    ...(item.error ? { error: item.error === TOO_BIG ? TOO_BIG : REJECTED } : {}),
    ...(item.unreadable ? { unreadable: true } : {}),
  };
}

/** Lo que se envía de un registro de la versión anterior, con su clave y su hora originales. */
const legacyPayload = (item: StoredPending) => ({
  ...item.payload, kind: item.kind, idempotency_key: item.key,
  written_at: validDate(item.payload?.written_at) ?? validDate(item.saved_at) ?? new Date().toISOString(),
});

async function removeSourceDraft(kind: QuickReportKind, token: string): Promise<void> {
  if (await deleteDraft(kind, token)) globalThis.window?.dispatchEvent(new Event(DRAFT_SENT));
}

async function finishDraftRemoval(item: StoredPending, token: string): Promise<void> {
  await removeSourceDraft(item.kind, token);
  await updatePending(item.key, (current) => {
    if (current.draftToken !== token) return;
    if (current.cleanupOnly) return null;
    const { draftToken, ...pending } = current;
    return pending;
  });
}

/** Nada vence: solo la persona borra lo que falta enviar o el código de lo que ya llegó. */
async function maintain(item: StoredPending): Promise<void> {
  if (item.draftToken && (item.sealed || item.sent || item.cleanupOnly)) return finishDraftRemoval(item, item.draftToken);
  if (item.sent) {
    if (item.payload || item.sealed) await changePending(item, pendingMetadata(item));
  } else if (item.payload) {
    const metadata = pendingMetadata(item);
    let sealed: SealedPending;
    // Si este navegador no puede cifrarlo, el pedido se conserva como estaba y se envía igual.
    try { sealed = await sealPending(legacyPayload(item), metadata); } catch { return; }
    await changePending(item, { ...metadata, sealed }).catch(() => {});
  } else if (!item.sealed && !item.unreadable) {
    await changePending(item, { ...item, unreadable: true });
  }
}

export async function pendingSnapshot(): Promise<{ items: PendingReport[]; storageError: boolean }> {
  let storageError = false;
  for (const item of await rows()) {
    try { await maintain(item); } catch { storageError = true; }
  }
  return { items: (await rows()).filter((item) => !item.cleanupOnly).map(pendingMetadata), storageError };
}

const saving = new Map<string, symbol>();

async function queuedDraftState(kind: QuickReportKind, key: string, payload: Record<string, unknown>): Promise<'absent' | 'existing' | 'unavailable'> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const existing = await get(key);
    if (!existing) return 'absent';
    if (existing.kind !== kind || existing.unreadable || existing.cleanupOnly) return 'unavailable';
    if (existing.sent) return 'existing';
    if (!existing.sealed) return 'unavailable';
    const { written_at, ...original } = await openPending(existing.sealed, existing);
    const candidate = { ...payload };
    if (kind === 'ayuda') {
      delete original.tracking_hash;
      delete candidate.tracking_hash;
    }
    if (JSON.stringify(original) !== JSON.stringify(candidate)) return 'unavailable';
    const current = await get(key);
    if (current && (same(current, existing) || current.sent)) return 'existing';
  }
  return 'unavailable';
}

export async function submitHelpDraft(
  token: string, key: string, payload: Record<string, unknown>, submit: () => Promise<void>,
): Promise<'existing' | 'submitted'> {
  const locks = globalThis.navigator?.locks;
  const run = async () => {
    const queued = await queuedDraftState('ayuda', key, payload).catch(() => 'absent');
    if (queued === 'existing') {
      // El evento de la pestaña que guardó el pedido no llega a esta ventana.
      notifyPendingChange();
      return 'existing' as const;
    }
    const reservation = !locks && queued === 'absent' ? await updateHelpReservation(token).catch(() => undefined) : undefined;
    if (reservation === 'busy') throw new Error('Ya se está enviando este borrador en otra pestaña. Si la cerraste, vuelve a intentarlo en tres minutos.');
    const current = reservation === undefined ? await getDraftInfo('ayuda').catch(() => undefined) : undefined;
    if (queued === 'unavailable' || reservation === 'stale' || (current !== undefined && current?.token !== token)) {
      throw new Error('Este borrador se envió, se borró o cambió en otra pestaña. Revisa esa pestaña antes de hacer otro pedido.');
    }
    try { await submit(); }
    catch (error) {
      if (reservation !== undefined) await updateHelpReservation(token, reservation).catch(() => {});
      throw error;
    }
    return 'submitted' as const;
  };
  return locks ? locks.request(`ayudaec-${key}`, run) : run();
}

export async function insertPending(kind: QuickReportKind, key: string, payload: Record<string, unknown>, draftToken?: string): Promise<boolean> {
  if (saving.has(key)) throw new DOMException('Este envío ya se está guardando.', 'ConstraintError');
  const started = Symbol();
  saving.set(key, started);
  try {
    const saved_at = new Date().toISOString();
    const item: StoredPending = { key, kind, saved_at, token: newKey(), ...(draftToken && { draftToken }) };
    const sealed = await sealPending({ ...payload, written_at: validDate(payload.written_at) ?? saved_at }, item);
    await transaction<void>('readwrite', (store, done) => {
      if (saving.get(key) !== started) throw new DOMException('Se canceló el envío.', 'AbortError');
      store.add({ ...item, sealed });
      done(undefined);
    });
    return true;
  } catch (error) {
    if (!draftToken || !(error instanceof DOMException)
      || (error.name !== 'ConstraintError' && error.name !== 'QuotaExceededError')) throw error;
    if (await queuedDraftState(kind, key, payload) !== 'existing') throw error;
    return false;
  } finally {
    if (saving.get(key) === started) saving.delete(key);
  }
}

export async function cleanupSentDraft(kind: QuickReportKind, key: string, draftToken: string): Promise<boolean> {
  try {
    await deleteDraft(kind, draftToken);
    return true;
  } catch {
    const cleanup: StoredPending = { key, kind, saved_at: new Date().toISOString(), draftToken, token: newKey(), cleanupOnly: true };
    await transaction<void>('readwrite', (store, done) => {
      store.add(cleanup);
      done(undefined);
    }).catch(() => {});
    return false;
  }
}

export async function deletePending(key: string): Promise<void> {
  saving.delete(key);
  let target: StoredPending | undefined;
  try {
    await updatePending(key, (item) => {
      if (!item.draftToken) return null;
      target = item;
      return { key, kind: item.kind, saved_at: item.saved_at, draftToken: item.draftToken, token: newKey(), cleanupOnly: true };
    });
  } catch (error) {
    // Sin cuota IndexedDB puede permitir delete aunque rechace put. Primero detener los reintentos.
    if (!target?.draftToken || !(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
    if (!await changePending(target, null)) throw error;
    await removeSourceDraft(target.kind, target.draftToken);
  }
}

export async function readPendingRecord(key: string): Promise<{ item: StoredPending; payload: Record<string, unknown> }> {
  const item = await get(key);
  if (!item || item.sent) throw unreadable();
  if (item.payload) return { item, payload: legacyPayload(item) };
  if (!item.sealed) throw unreadable();
  let payload: Record<string, unknown>;
  try { payload = await openPending(item.sealed, item); }
  catch (error) {
    // La copia no se borra: puede abrir en otro intento, y solo la persona decide descartarla.
    if (!item.unreadable && error instanceof DOMException && error.name === 'DataError') await changePending(item, { ...item, unreadable: true });
    throw error;
  }
  if (item.unreadable) {
    const { unreadable: _unreadable, ...readable } = item;
    await changePending(item, readable);
    return readPendingRecord(key);
  }
  const current = await get(key);
  if (!current || !same(current, item)) throw unreadable();
  return { item, payload };
}
