import { MAX_PHOTOS, type QuickReportKind } from '../types/quickReports';
import type { Coords } from './data';
import { localTransaction, openContent, sealContent, storageUnavailable, type SealedContent } from './localStorage';

export interface DraftContent {
  topic: string;
  province: string;
  place: string;
  details: string;
  phone: string;
  at: Coords | null;
  photos: string[];
}

export interface DraftInfo { token: string; saved_at: string }
interface StoredDraft extends DraftInfo { kind: QuickReportKind; sealed: SealedContent; sendingUntil?: number }

const shape = { name: 'ayudaec-borradores', version: 1, store: 'borradores', keyPath: 'kind' };
const unreadable = () => new DOMException('No se pudo leer el borrador guardado.', 'DataError');
const stale = () => new DOMException('El borrador cambió en otra pestaña. Vuelve a abrirlo.', 'ConstraintError');
const fields = ['topic', 'province', 'place', 'details', 'phone', 'at', 'photos'];
const textFields = ['topic', 'province', 'place', 'details', 'phone'] as const;
const validKind = (kind: QuickReportKind) => { if (kind !== 'ayuda' && kind !== 'reporte') throw unreadable(); };
const validDate = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const tokenOf = (value: StoredDraft) => typeof value.token === 'string' && /^[a-f0-9]{32}$/.test(value.token) ? value.token : '';
const identity = (item: DraftInfo & { kind: QuickReportKind }) => new TextEncoder().encode(JSON.stringify(['borrador', item.kind, item.token, item.saved_at]));

function content(value: unknown, opening = false): DraftContent {
  if (!record(value) || textFields.some((field) => typeof value[field] !== 'string')
    || (opening && Object.keys(value).some((key) => !fields.includes(key)))) throw unreadable();
  let at: Coords | null = null;
  if (value.at !== null) {
    const p = value.at;
    if (!record(p) || typeof p.lat !== 'number' || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90
      || typeof p.lng !== 'number' || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180
      || typeof p.accuracy !== 'number' || !Number.isFinite(p.accuracy) || p.accuracy < 0
      || (opening && Object.keys(p).some((key) => !['lat', 'lng', 'accuracy'].includes(key)))) throw unreadable();
    at = { lat: p.lat, lng: p.lng, accuracy: p.accuracy };
  }
  if (!Array.isArray(value.photos) || value.photos.length > MAX_PHOTOS || Array.from(value.photos).some((photo) => {
    if (typeof photo !== 'string' || photo.length > 1_600_000 || !photo.startsWith('data:image/jpeg;base64,')) return true;
    const bytes = photo.slice('data:image/jpeg;base64,'.length);
    return !bytes.length || bytes.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(bytes);
  })) throw unreadable();
  return {
    topic: value.topic as string, province: value.province as string, place: value.place as string,
    details: value.details as string, phone: value.phone as string, at, photos: [...value.photos],
  };
}

const get = (kind: QuickReportKind) => localTransaction<StoredDraft | undefined>(shape, 'readonly', (store, done) => {
  const request = store.get(kind);
  request.onsuccess = () => done(request.result);
});

export async function getDraftInfo(kind: QuickReportKind): Promise<DraftInfo | null> {
  validKind(kind);
  const item = await get(kind);
  if (!item) return null;
  return { token: tokenOf(item), saved_at: validDate(item.saved_at) ? item.saved_at : '' };
}

export async function readDraft(kind: QuickReportKind, token: string): Promise<DraftContent> {
  validKind(kind);
  const item = await get(kind);
  if (!item || tokenOf(item) !== token) throw stale();
  if (item.kind !== kind || !tokenOf(item) || !validDate(item.saved_at)) throw unreadable();
  if (!globalThis.crypto?.subtle) throw storageUnavailable();
  let result: DraftContent;
  try { result = content(await openContent(item.sealed, identity(item)), true); }
  catch { throw unreadable(); }
  const current = await get(kind);
  if (!current || tokenOf(current) !== token) throw stale();
  return result;
}

export async function writeDraft(kind: QuickReportKind, value: DraftContent, expectedToken: string | null): Promise<DraftInfo> {
  validKind(kind);
  if (expectedToken !== null && typeof expectedToken !== 'string') throw unreadable();
  const snapshot = content(value);
  if (!globalThis.crypto?.subtle) throw storageUnavailable();
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const metadata = { kind, token, saved_at: new Date().toISOString() };
  const item: StoredDraft = { ...metadata, sealed: await sealContent(snapshot, identity(metadata)) };
  return localTransaction<DraftInfo>(shape, 'readwrite', (store, done, fail) => {
    const request = store.get(kind);
    request.onsuccess = () => {
      const current: StoredDraft | undefined = request.result;
      if (expectedToken === null ? !!current : !current || tokenOf(current) !== expectedToken) { fail(stale()); return; }
      store.put(item);
      done({ token, saved_at: item.saved_at });
    };
  });
}

export async function deleteDraft(kind: QuickReportKind, token: string): Promise<boolean> {
  validKind(kind);
  return localTransaction<boolean>(shape, 'readwrite', (store, done) => {
    const request = store.get(kind);
    request.onsuccess = () => {
      const current: StoredDraft | undefined = request.result;
      if (!current || tokenOf(current) !== token) { done(false); return; }
      store.delete(kind);
      done(true);
    };
  });
}

// Sin Web Locks, dos pestañas aún pueden comprobar y reservar la misma versión en una sola transacción.
// La reserva cubre los dos minutos del envío más la escritura local y vence si se cierra la pestaña.
const RESERVATION_MS = 180_000;

export function updateHelpReservation(token: string, release?: number): Promise<number | 'busy' | 'stale'> {
  return localTransaction(shape, 'readwrite', (store, done) => {
    const request = store.get('ayuda');
    request.onsuccess = () => {
      const item: StoredDraft | undefined = request.result;
      if (!item || tokenOf(item) !== token) { done('stale'); return; }
      if (release !== undefined) {
        if (item.sendingUntil === release) {
          delete item.sendingUntil;
          store.put(item);
        }
        done(release);
        return;
      }
      const now = Date.now();
      if (item.sendingUntil && item.sendingUntil > now && item.sendingUntil <= now + RESERVATION_MS) { done('busy'); return; }
      item.sendingUntil = now + RESERVATION_MS;
      store.put(item);
      done(item.sendingUntil);
    };
  });
}
