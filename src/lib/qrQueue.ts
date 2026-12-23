import type { DonationLot } from '../types/sitedeck';

export const QR_QUEUE_KEY = 'ayudaec_offline_qr_queue';
type QueueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface QueuedQrConfirm {
  folio: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  attempts?: number;
  retry_at?: number;
  error?: string;
  /** La sesión venció: se conserva y se envía al volver a entrar. */
  needs_login?: boolean;
}

export function readQrQueue(storage: QueueStorage): QueuedQrConfirm[] {
  const raw = storage.getItem(QR_QUEUE_KEY);
  if (raw === null) return [];
  const items = JSON.parse(raw);
  if (!Array.isArray(items) || items.some(item =>
    typeof item?.folio !== 'string' || !item.folio ||
    typeof item.idempotency_key !== 'string' || !item.idempotency_key ||
    !item.payload || typeof item.payload !== 'object' ||
    (item.retry_at !== undefined && !Number.isSafeInteger(item.retry_at)) ||
    (item.attempts !== undefined && (!Number.isSafeInteger(item.attempts) || item.attempts < 0))
  )) throw new Error('No se reconoce la cola de recepciones.');
  return items;
}

export function enqueueQr(storage: QueueStorage, item: QueuedQrConfirm) {
  const queue = readQrQueue(storage);
  if (!queue.some(q => q.idempotency_key === item.idempotency_key)) {
    queue.push(item);
    storage.setItem(QR_QUEUE_KEY, JSON.stringify(queue));
  }
  return queue;
}

// Un reenvío corregido puede resolver un rechazo previo del mismo folio.
export function acknowledgeQr(storage: QueueStorage, folio: string) {
  const remaining = readQrQueue(storage).filter(item => item.folio !== folio);
  storage.setItem(QR_QUEUE_KEY, JSON.stringify(remaining));
  return remaining;
}

// Retry-After admite segundos o una fecha HTTP. Sin indicación, aplicar la pauta de sincronización.
function retryTime(value: string | null, attempts: number): number {
  const now = Date.now();
  if (value) {
    const time = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
    if (Number.isSafeInteger(time) && time > now) return time;
  }
  const delays = [5, 15, 45, 120, 600];
  return now + (delays[Math.min(attempts, delays.length - 1)] * 1000) + Math.floor(Math.random() * 1000);
}

type QrResult =
  | { ok: true; donation: DonationLot; deduplicated: boolean }
  | { ok: false; pending: QueuedQrConfirm; throttled: boolean };

export async function sendQr(item: QueuedQrConfirm, request = fetch, offlineSync = false): Promise<QrResult> {
  let retryAfter: string | null = null;
  let throttled = false;
  try {
    const res = await request('/api/v1/donations/' + encodeURIComponent(item.folio) + '/confirm-qr', {
      method: 'POST',
      signal: AbortSignal.timeout?.(30_000),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': item.idempotency_key },
      body: JSON.stringify(offlineSync ? { ...item.payload, source_mode: 'offline_sync' } : item.payload),
    });
    retryAfter = res.headers.get('Retry-After');
    throttled = res.status === 429;
    const data = await res.json().catch(() => null);
    const confirmedAt = data?.donation?.qr_confirmation?.confirmed_at;
    if (res.ok && data?.donation?.folio === item.folio &&
        typeof confirmedAt === 'string' && Number.isFinite(Date.parse(confirmedAt))) {
      return { ok: true, donation: data.donation, deduplicated: Boolean(data.deduplicated) };
    }
    if (res.status === 401) {
      return { ok: false, pending: { ...item, retry_at: undefined, error: undefined, needs_login: true }, throttled: false };
    }
    if (res.status >= 400 && res.status < 500 && !throttled && res.status !== 408) {
      const error = typeof data?.error === 'string' && data.error
        ? data.error : 'Revisa la recepción (HTTP ' + res.status + ').';
      return { ok: false, pending: { ...item, retry_at: undefined, error, needs_login: undefined }, throttled: false };
    }
  } catch {
    // Un corte de red puede ocurrir después de que el servidor registró la recepción.
  }
  const attempts = item.attempts ?? 0;
  return {
    ok: false, throttled,
    pending: { ...item, attempts: attempts + 1, retry_at: retryTime(retryAfter, attempts), error: undefined, needs_login: undefined },
  };
}

export async function syncQrQueue(storage: QueueStorage, manual = false, request = fetch) {
  let synced = 0;
  for (const { idempotency_key } of readQrQueue(storage)) {
    const item = readQrQueue(storage).find(q => q.idempotency_key === idempotency_key);
    if (!item) continue;
    if ((item.retry_at ?? 0) > Date.now() || ((item.error || item.needs_login) && !manual)) continue;
    const result = await sendQr(item, request, true);
    if (result.ok) {
      acknowledgeQr(storage, result.donation.folio);
      synced++;
      continue;
    }
    // Puede haber nuevas recepciones mientras esperamos la respuesta.
    const queue = readQrQueue(storage);
    const index = queue.findIndex(q => q.idempotency_key === item.idempotency_key);
    if (index === -1) continue;
    queue[index] = result.pending;
    if (result.throttled) {
      for (const q of queue) q.retry_at = Math.max(q.retry_at ?? 0, result.pending.retry_at!);
    }
    storage.setItem(QR_QUEUE_KEY, JSON.stringify(queue));
    if (result.throttled || result.pending.needs_login) break;
  }
  return { synced, queue: readQrQueue(storage) };
}
