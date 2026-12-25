import { useEffect, useState } from 'react';
import { parsePacket } from '../lib/relayPacket';

/** Pedidos de otras personas que este teléfono lleva cifrados hasta encontrar señal. Aquí no se pueden leer. */
export interface Carried { tag: string; packet: string; at: number; /** El servidor no lo pudo abrir: repetirlo no sirve. */ bad?: true }

const KEY = 'ayudaec_relevo_llave';
const ITEM = 'ayudaec_relevo_lleva_';
const DONE = 'ayudaec_relevo_entregados';
const CHANGED = 'ayudaec-relevo';
const RETRY_MS = 30_000;
const SEND_MS = 30_000;
/** Un pedido más viejo ya no orienta a nadie, y no debe quedarse para siempre en un teléfono ajeno. */
const KEEP_MS = 7 * 86_400_000;

const changed = () => window.dispatchEvent(new Event(CHANGED));
/** El almacenamiento puede estar bloqueado: entonces la función no aparece, y lo demás sigue igual. */
function safely<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/** Sin `crypto.subtle` (páginas sin https) no se puede cifrar. */
const canSeal = () => Boolean(globalThis.crypto?.subtle);
const readKey = () => (canSeal() ? safely(() => localStorage.getItem(KEY), null) : null);

/** Dibujar el QR va aparte para no hacer más pesada la portada. */
export const loadCode = () => import('./RelayCode').then((m) => m.default);

/** Con señal, deja listo lo que hará falta sin ella: la llave pública del servidor y lo que dibuja el QR. */
async function refreshKey(): Promise<void> {
  if (!navigator.onLine) return;
  try {
    const res = await fetch('/api/v1/relevo');
    if (!res.ok) return;
    const { key } = await res.json() as { key?: unknown };
    if (typeof key === 'string') localStorage.setItem(KEY, key);
    else if (key === null) localStorage.removeItem(KEY);
    changed();
    if (readKey()) await loadCode();
  } catch {
    /* sin señal o sin almacenamiento: queda la que ya estaba */
  }
}

function list(): Carried[] {
  return safely(() => Object.keys(localStorage).filter((k) => k.startsWith(ITEM)).flatMap((k) => {
    const item = safely(() => JSON.parse(localStorage.getItem(k) ?? '') as Omit<Carried, 'tag'>, null);
    if (item && Date.now() - item.at < KEEP_MS) return [{ ...item, tag: k.slice(ITEM.length) }];
    localStorage.removeItem(k);
    return [];
  }), []);
}
const save = ({ tag, ...item }: Carried) => localStorage.setItem(ITEM + tag, JSON.stringify(item));
const delivered = () => safely(() => Number(localStorage.getItem(DONE)) || 0, 0);

/** Si es el mismo pedido escaneado otra vez, reemplaza al anterior. */
export async function carry(packet: string): Promise<boolean> {
  const parsed = await parsePacket(packet);
  if (!parsed) return false;
  const ok = safely(() => { save({ tag: parsed.tag, packet, at: Date.now() }); return true; }, false);
  changed();
  if (ok) void sendCarried();
  return ok;
}

export function dropCarried(): void {
  safely(() => list().forEach((i) => localStorage.removeItem(ITEM + i.tag)), undefined);
  changed();
}
export function dismissDelivered(): void {
  safely(() => localStorage.removeItem(DONE), undefined);
  changed();
}

let sending = false;
/** Entrega lo que lleva. Repetir es seguro: el servidor reconoce el pedido y no lo duplica. */
export async function sendCarried(): Promise<void> {
  if (sending) return;
  sending = true;
  changed();
  try {
    for (const item of list()) {
      if (item.bad) continue;
      const stop = new AbortController();
      const timer = window.setTimeout(() => stop.abort(), SEND_MS);
      try {
        const res = await fetch('/api/v1/relevo', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packet: item.packet }), signal: stop.signal,
        });
        // Un portal de wifi puede responder 200 con otra cosa: solo cuenta la confirmación del servidor.
        const body = await res.json().catch(() => null) as { delivered?: unknown } | null;
        if (res.ok && body?.delivered === true) {
          localStorage.setItem(DONE, String(delivered() + 1));
          localStorage.removeItem(ITEM + item.tag);
        } else if (res.status === 422) save({ ...item, bad: true });
        else if (res.status === 429) break;
      } finally {
        window.clearTimeout(timer);
      }
      changed();
    }
  } catch {
    /* sigue sin señal: queda para el próximo intento */
  } finally {
    sending = false;
    changed();
  }
}

export interface RelayState { serverKey: string | null; items: Carried[]; delivered: number; sending: boolean }
const read = (): RelayState => ({ serverKey: readKey(), items: list(), delivered: delivered(), sending });

export function useRelay(): RelayState {
  const [state, setState] = useState(read);
  useEffect(() => {
    const update = () => setState(read());
    window.addEventListener(CHANGED, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return state;
}

/** Va una sola vez, en la página: busca la llave y entrega lo que lleva en cuanto hay señal. */
export function useRelayDelivery(): void {
  useEffect(() => {
    const retry = () => {
      if (!document.hidden && navigator.onLine && list().some((i) => !i.bad)) void sendCarried();
    };
    const online = () => { void refreshKey(); retry(); };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', retry);
    const timer = window.setInterval(retry, RETRY_MS);
    online();
    return () => {
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', retry);
      window.clearInterval(timer);
    };
  }, []);
}
