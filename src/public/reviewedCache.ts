import type { Item } from './data';

export type ReviewedData = Record<'centros' | 'albergues' | 'vias' | 'alertas' | 'necesidades', Item[]>;
export interface ReviewedState {
  data: ReviewedData | null;
  failed: boolean;
  savedAt: string | null;
  fromCache: boolean;
  storageFailed: boolean;
  refreshing: boolean;
}

export const REVIEWED_CACHE_KEY = 'ayudaecuador:public-reviewed:v1';
const empty = (): ReviewedData => ({ centros: [], albergues: [], vias: [], alertas: [], necesidades: [] });
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

type SavedItem = Pick<Item, 'id' | 'title' | 'sub' | 'provinces' | 'at' | 'freshHours' | 'donatable' | 'state'>;

function safeItem(value: unknown): SavedItem | null {
  if (!object(value) || typeof value.id !== 'string' || !value.id || typeof value.title !== 'string'
    || typeof value.sub !== 'string' || !Array.isArray(value.provinces)
    || !value.provinces.every((p) => typeof p === 'string') || typeof value.at !== 'string'
    || (value.at !== '' && !date(value.at)) || typeof value.freshHours !== 'number'
    || !Number.isFinite(value.freshHours) || value.freshHours <= 0) return null;
  return {
    id: value.id, title: value.title, sub: value.sub, provinces: [...value.provinces],
    at: value.at, freshHours: value.freshHours,
    ...(typeof value.donatable === 'boolean' ? { donatable: value.donatable } : {}),
    ...(object(value.state) && value.state.tone === 'warn' && value.state.label === 'Por confirmar'
      ? { state: { tone: 'warn' as const, label: 'Por confirmar' } } : {}),
  };
}

function project(items: unknown[]): SavedItem[] {
  const rows = items.map(safeItem).filter((i): i is SavedItem => i !== null);
  if (items.length && !rows.length) throw new Error('Lista inválida');
  return rows;
}

export function encodeReviewedSnapshot(data: ReviewedData, savedAt: string): string {
  return JSON.stringify({ version: 1, savedAt, albergues: project(data.albergues), necesidades: project(data.necesidades) });
}

export function decodeReviewedSnapshot(raw: string): { data: ReviewedData; savedAt: string } {
  const value: unknown = JSON.parse(raw);
  if (!object(value) || value.version !== 1 || !date(value.savedAt)
    || !Array.isArray(value.albergues) || !Array.isArray(value.necesidades)) throw new Error('Copia inválida');
  const restore = (rows: unknown[]): Item[] => project(rows).map(row => ({ ...row, point: null, facts: [], source: null }));
  const data = empty();
  data.albergues = restore(value.albergues);
  data.necesidades = restore(value.necesidades);
  return { data, savedAt: value.savedAt };
}

interface Environment {
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  fetch: typeof fetch;
  online: () => boolean;
  events: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
}

export function createReviewedSource(read: (body: unknown) => ReviewedData, env: Environment) {
  let state: ReviewedState | undefined;
  let request = 0;
  let abort: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const getSnapshot = (): ReviewedState => {
    if (!state) {
      state = { data: null, failed: false, savedAt: null, fromCache: false, storageFailed: false, refreshing: false };
      try {
        const raw = env.storage()?.getItem(REVIEWED_CACHE_KEY);
        if (raw) state = { ...state, ...decodeReviewedSnapshot(raw), fromCache: true };
      } catch { state.storageFailed = true; }
    }
    return state;
  };
  const update = (next: Partial<ReviewedState>) => {
    state = { ...getSnapshot(), ...next };
    listeners.forEach((listener) => listener());
  };
  const cancel = () => {
    request++;
    abort?.abort();
    clearTimeout(timer);
  };
  const newerCopy = (since: string | null) => {
    try {
      const value = env.storage()?.getItem(REVIEWED_CACHE_KEY);
      // Una clave borrada (null) invalida la copia en memoria. Un fallo de lectura no.
      if (value == null) return value;
      const copy = decodeReviewedSnapshot(value);
      if (!since || Date.parse(copy.savedAt) > Date.parse(since)) return copy;
    } catch {
      return;
    }
  };
  const syncTabs = (event?: Event) => {
    const key = (event as StorageEvent | undefined)?.key;
    if (key != null && key !== REVIEWED_CACHE_KEY) return;
    const current = getSnapshot();
    const copy = newerCopy(current.savedAt);
    if (copy === null && current.data && !current.storageFailed) {
      cancel();
      update({ data: null, savedAt: null, fromCache: false, failed: true, refreshing: false });
    }
    if (!copy) return;
    const { albergues, necesidades } = copy.data;
    update({ data: { ...(current.data ?? empty()), albergues, necesidades },
      savedAt: copy.savedAt, fromCache: true, failed: false, storageFailed: false });
  };
  const retry = () => {
    cancel();
    const current = getSnapshot();
    const online = env.online();
    update({ failed: !online && !current.data, fromCache: !!current.data, refreshing: online });
    if (!online) return;
    const generation = request;
    const controller = new AbortController();
    abort = controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    timer = timeout;
    Promise.resolve().then(() => env.fetch('/api/public/reviewed', {
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    }))
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((body) => {
        if (generation !== request) return;
        const data = read(body);
        if (!date(body.generated_at)) throw new Error('Fecha de descarga inválida');
        const savedAt = body.generated_at;
        // Otra pestaña puede haber recibido una lista más reciente mientras esta petición viajaba.
        const newer = newerCopy(savedAt);
        if (newer) {
          const { albergues, necesidades } = newer.data;
          update({ data: { ...data, albergues, necesidades }, savedAt: newer.savedAt,
            failed: false, fromCache: true, storageFailed: false, refreshing: false });
          return;
        }
        let storageFailed = false;
        try {
          const storage = env.storage();
          if (storage) storage.setItem(REVIEWED_CACHE_KEY, encodeReviewedSnapshot(data, savedAt));
          else storageFailed = true;
        } catch {
          storageFailed = true;
          // Una copia anterior podría volver a mostrar albergues que ya se retiraron.
          try { env.storage()?.removeItem(REVIEWED_CACHE_KEY); } catch {}
        }
        update({ data, savedAt, failed: false, fromCache: false, storageFailed, refreshing: false });
      })
      .catch(() => {
        if (generation !== request) return;
        const available = !!getSnapshot().data;
        update({ failed: !available, fromCache: available, refreshing: false });
      })
      .finally(() => clearTimeout(timeout));
  };
  const offline = () => {
    cancel();
    update({ fromCache: !!getSnapshot().data, failed: !getSnapshot().data, refreshing: false });
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) {
      syncTabs();
      env.events?.addEventListener('storage', syncTabs);
      env.events?.addEventListener('online', retry);
      env.events?.addEventListener('offline', offline);
      retry();
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        cancel();
        env.events?.removeEventListener('storage', syncTabs);
        env.events?.removeEventListener('online', retry);
        env.events?.removeEventListener('offline', offline);
      }
    };
  };
  return { getSnapshot, subscribe, retry };
}
