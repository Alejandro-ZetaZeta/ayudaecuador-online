import { reportStore } from './reportStore';
import { MAX_AGE_MS, type OutboxItem, type ReportPayload, type ReportStore } from './reportOutboxTypes';

const REQUEST_MS = 120_000;
const LEASE_MS = REQUEST_MS + 30_000;
const STORAGE_RETRY_MS = 30_000;

interface OutboxOptions {
  store: ReportStore;
  fetch?: typeof fetch;
  now?: () => number;
  online?: () => boolean;
  events?: EventTarget;
  setTimer?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
  createChannel?: () => BroadcastChannel;
}

export function createReportOutbox(options: OutboxOptions) {
  const store = options.store;
  const request = options.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const now = options.now ?? Date.now;
  const online = options.online ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const events = options.events ?? (typeof window === 'undefined' ? undefined : window);
  const setTimer = options.setTimer ?? ((callback, delay) => setTimeout(callback, delay));
  const clearTimer = options.clearTimer ?? clearTimeout;
  const listeners = new Set<() => void>();
  let snapshot: { items: OutboxItem[]; storageError: boolean } = Object.freeze({ items: [], storageError: false });
  Object.freeze(snapshot.items);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let channel: BroadcastChannel | undefined;
  let running: Promise<void> | undefined;
  let again = false;
  let storageRequested = false;
  let retryStorage = false;
  let refreshId = 0;

  function publish(items: OutboxItem[], storageError: boolean) {
    const next = items.map(item => Object.freeze({
      ...item, ...(item.receipt ? { receipt: Object.freeze({ ...item.receipt }) } : {}),
    })).sort((a, b) => a.createdAt - b.createdAt || a.key.localeCompare(b.key));
    if (snapshot.storageError === storageError && JSON.stringify(snapshot.items) === JSON.stringify(next)) return;
    Object.freeze(next);
    snapshot = Object.freeze({ items: next, storageError });
    listeners.forEach(listener => listener());
  }

  function storageFailed() {
    // Al reabrir aún no sabemos si quedan envíos. Hay que volver a leer aunque no se muestre un aviso.
    retryStorage = true;
    publish(snapshot.items, storageRequested || snapshot.items.length > 0);
    if (!running) schedule();
  }

  async function refresh() {
    const id = ++refreshId;
    try {
      const items = await store.list();
      if (id === refreshId) {
        retryStorage = false;
        publish(items, false);
      }
    } catch (error) {
      if (id === refreshId) throw error;
    }
  }

  function announce() {
    try { channel?.postMessage('changed'); } catch { /* La escritura confirmada no depende del canal. */ }
  }

  function schedule() {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
    if (!listeners.size) return;
    const time = now();
    if (retryStorage) {
      timer = setTimer(wake, STORAGE_RETRY_MS);
      return;
    }
    let next = channel ? Infinity : time + STORAGE_RETRY_MS;
    for (const item of snapshot.items) {
      const terminal = item.status === 'sent' || item.status === 'expired';
      const expiration = item.createdAt + MAX_AGE_MS * (terminal ? 2 : 1);
      next = Math.min(next, item.status === 'sending' ? Math.max(expiration, item.retryAt) : expiration);
      if (item.status === 'sending' || (online() && item.status === 'pending')) next = Math.min(next, item.retryAt);
    }
    if (Number.isFinite(next)) timer = setTimer(wake, Math.max(0, next - time));
  }

  async function change(key: string, update: Parameters<ReportStore['change']>[1]) {
    const changed = await store.change(key, update);
    if (changed !== undefined) announce();
    return changed;
  }

  async function send(claim: OutboxItem) {
    const owns = (item: OutboxItem) => item.status === 'sending'
      && item.attempts === claim.attempts && item.retryAt === claim.retryAt;
    const finish = (update: (item: OutboxItem) => OutboxItem) => change(claim.key, item => owns(item) ? update(item) : undefined);
    let payload: ReportPayload;
    try {
      payload = await store.read(claim.key);
    } catch (error) {
      if (error instanceof Error && (error.name === 'DataError' || error.name === 'OperationError')) {
        await finish(item => ({ ...item, status: 'failed', error: 'unreadable', retryAt: 0 }));
        return;
      }
      throw error;
    }
    if (payload.idempotency_key !== claim.key || payload.kind !== claim.kind) {
      await finish(item => ({ ...item, status: 'failed', error: 'unreadable', retryAt: 0 }));
      return;
    }
    const stillOwned = await store.change(claim.key, item => owns(item) ? item : undefined);
    if (!stillOwned) return;
    if (now() - claim.createdAt >= MAX_AGE_MS) {
      await finish(item => ({ ...item, status: 'expired', retryAt: 0 }));
      return;
    }

    if (now() >= claim.retryAt) return;
    if (!online()) {
      await finish(item => ({ ...item, status: 'pending', retryAt: 0 }));
      return;
    }

    let result: Pick<OutboxItem, 'status' | 'error' | 'retryAt' | 'receipt'>;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        request('/api/v1/quick-reports', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload), credentials: 'omit', redirect: 'error',
          signal: controller.signal, cache: 'no-store',
        }).then(async response => ({ response, body: response.ok ? await response.json() as unknown : undefined })),
        new Promise<never>((_, reject) => {
          timeout = setTimer(() => {
            controller.abort();
            reject(new Error('timeout'));
          }, REQUEST_MS);
        }),
      ]);
      const { response: res, body } = response;
      if (res.ok) {
        const receipt = body as { id?: unknown; photos_saved?: unknown } | null;
        if (!receipt || typeof receipt.id !== 'string' || !receipt.id.trim()
          || !Number.isInteger(receipt.photos_saved) || (receipt.photos_saved as number) < 0
          || (receipt.photos_saved as number) > payload.photos.length) {
          result = { status: 'failed', error: 'unconfirmed', retryAt: 0 };
        } else {
          result = { status: 'sent', retryAt: 0, receipt: { id: receipt.id, noPhotos: (receipt.photos_saved as number) < payload.photos.length } };
        }
      } else if (res.status === 429 || res.status >= 500 || res.status === 408) {
        const retryAfter = res.headers.get('Retry-After');
        const delay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000
          : retryAfter ? Date.parse(retryAfter) - now() : 0;
        result = { status: 'pending', error: res.status === 429 ? 'busy' : 'network',
          retryAt: now() + Math.max(backoff(claim.attempts), Number.isFinite(delay) ? Math.min(delay, 3_600_000) : 0) };
      } else {
        result = { status: 'failed', error: 'rejected', retryAt: 0 };
      }
    } catch (error) {
      result = error instanceof SyntaxError
        ? { status: 'failed', error: 'unconfirmed', retryAt: 0 }
        : { status: 'pending', error: 'network', retryAt: now() + backoff(claim.attempts) };
    } finally {
      if (timeout !== undefined) clearTimer(timeout);
    }
    await finish(item => ({ ...item, error: undefined, receipt: undefined, ...result }));
  }

  async function drain() {
    try {
      do {
        again = false;
        await refresh();
        for (const entry of snapshot.items) {
          const time = now();
          if (time - entry.createdAt >= MAX_AGE_MS * 2) {
            await change(entry.key, item => time - item.createdAt >= MAX_AGE_MS * 2 ? null : undefined);
          } else if (time - entry.createdAt >= MAX_AGE_MS) {
            await change(entry.key, item => item.status !== 'sent' && item.status !== 'expired'
              && !(item.status === 'sending' && item.retryAt > time)
              && time - item.createdAt >= MAX_AGE_MS ? { ...item, status: 'expired', retryAt: 0, error: undefined } : undefined);
          } else if (entry.status === 'sending' && entry.retryAt <= time && !online()) {
            await change(entry.key, item => item.status === 'sending' && item.retryAt <= time
              ? { ...item, status: 'pending', retryAt: 0, error: 'network' } : undefined);
          } else if (online() && (entry.status === 'pending' || entry.status === 'sending') && entry.retryAt <= time) {
            const claim = await change(entry.key, item =>
              (item.status === 'pending' || item.status === 'sending') && item.retryAt <= time
                && time - item.createdAt < MAX_AGE_MS
                ? { ...item, status: 'sending', attempts: item.attempts + 1, retryAt: time + LEASE_MS, error: undefined }
                : undefined);
            if (claim) {
              await refresh();
              await send(claim);
            }
          }
        }
        await refresh();
      } while (again);
    } catch {
      again = false;
      storageFailed();
    }
  }

  function wake() {
    if (running) { again = true; return; }
    running = drain().finally(() => {
      running = undefined;
      if (again) wake();
      else schedule();
    });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        for (const event of ['online', 'pageshow', 'focus', 'visibilitychange']) events?.addEventListener(event, wake);
        try {
          channel = options.createChannel?.() ?? (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
            ? new BroadcastChannel('ayuda-report-outbox') : undefined);
          channel?.addEventListener('message', wake);
        } catch { /* El sondeo conserva la sincronización si el navegador bloquea el canal. */ }
        wake();
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          for (const event of ['online', 'pageshow', 'focus', 'visibilitychange']) events?.removeEventListener(event, wake);
          channel?.removeEventListener('message', wake);
          channel?.close();
          channel = undefined;
          if (timer !== undefined) clearTimer(timer);
          timer = undefined;
        }
      };
    },
    async enqueue(payload: ReportPayload): Promise<void> {
      storageRequested = true;
      try {
        await store.insert(payload, now());
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'ConstraintError') {
          storageFailed();
          throw error;
        }
      }
      announce();
      try { await refresh(); } catch { storageFailed(); }
      wake();
    },
    async retry(key: string): Promise<void> {
      try {
        await change(key, item => (item.status === 'pending' || item.status === 'failed') && now() - item.createdAt < MAX_AGE_MS
          ? { ...item, status: 'pending', retryAt: 0, error: undefined } : undefined);
        await refresh();
        wake();
      } catch (error) { storageFailed(); throw error; }
    },
    async remove(key: string, expected?: OutboxItem['status']): Promise<boolean> {
      try {
        const removed = await change(key, item => item.status === 'sending' || (expected && item.status !== expected) ? undefined : null);
        await refresh();
        schedule();
        return removed === null;
      } catch (error) { storageFailed(); throw error; }
    },
  };
}

function backoff(attempts: number) {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.min(6, Math.max(0, attempts - 1)));
}

export const reportOutbox = createReportOutbox({ store: reportStore });
