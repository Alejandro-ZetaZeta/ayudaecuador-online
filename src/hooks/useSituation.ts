import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAlerts, parseRoads, type SituationAlert, type SituationRoad } from '../lib/situation';

/** Mantiene al día los datos y su antigüedad en pestañas que quedan abiertas. */
const REFRESH_MS = 5 * 60 * 1000;

export type FeedStatus = 'loading' | 'ready' | 'error';

interface Feed<T> {
  status: FeedStatus;
  items: T[];
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Alertas y vías para la portada. Cada fuente falla por separado y nunca borra lo ya cargado. */
export function useSituation() {
  const [alerts, setAlerts] = useState<Feed<SituationAlert>>({ status: 'loading', items: [] });
  const [roads, setRoads] = useState<Feed<SituationRoad>>({ status: 'loading', items: [] });
  const controllerRef = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    const load = async <T,>(
      url: string,
      parse: (payload: unknown) => T[],
      setFeed: (update: (prev: Feed<T>) => Feed<T>) => void
    ) => {
      setFeed((prev) => (prev.items.length > 0 ? prev : { ...prev, status: 'loading' }));
      try {
        const items = parse(await fetchJson(url, controller.signal));
        if (!controller.signal.aborted) setFeed(() => ({ status: 'ready', items }));
      } catch {
        if (!controller.signal.aborted) setFeed((prev) => ({ ...prev, status: 'error' }));
      }
    };

    void load('/api/v1/emergencies', parseAlerts, setAlerts);
    void load('/api/v1/infrastructure', parseRoads, setRoads);
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener('online', reload);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', reload);
      controllerRef.current?.abort();
    };
  }, [reload]);

  return { alerts, roads, reload };
}
