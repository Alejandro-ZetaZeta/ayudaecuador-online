import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ECUADOR_PROVINCES } from '../types/sitedeck';
import {
  TIP_COLORS, TIP_GARMENTS, TIP_TIMES,
  type PendingTip, type SightingTip, type TipReceipt,
} from '../types/reunificationTip';

const inputStyle = 'nb-input w-full min-h-11 px-3 py-2 mt-1';
const actionStyle = 'nb-btn text-sm min-h-11 px-4 py-2';
const primaryStyle = actionStyle + ' nb-btn-primary disabled:opacity-60';
const time = (stamp: string) => new Date(stamp).toLocaleString('es-EC', { timeZone: 'America/Guayaquil' });

async function request<T>(route: string, body?: object, token?: string): Promise<T> {
  const response = await fetch('/api/v2/reunification/tips' + route, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: 'omit',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud.');
  return result;
}

function Choice({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <label>{label}
      <select name={name} required defaultValue="" className={inputStyle}>
        <option value="" disabled>Selecciona una opción</option>
        {options.map(option => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function WitnessForm({ receiver }: { receiver: string }) {
  const [secret] = useState(() => crypto.randomUUID());
  const [receipt, setReceipt] = useState<TipReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!receipt) return;
    result.current?.focus({ preventScroll: true });
    result.current?.scrollIntoView({ block: 'center' });
  }, [receipt]);

  async function send(route: '' | '/status' | '/withdraw', form?: FormData) {
    setBusy(true);
    setError('');
    try {
      const response = await request<TipReceipt>(route, {
        ...(form && { ...Object.fromEntries(form), receiver, consent: form.has('consent') }),
        receipt: secret,
      });
      setReceipt(response);
    } catch (err) {
      setError(err instanceof TypeError || err instanceof DOMException || !(err instanceof Error)
        ? 'Sin confirmación de la bandeja. Reintenta desde aquí para evitar duplicar el aviso.'
        : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <p role="alert">{error}</p>}
      {!receipt ? (
        <form autoComplete="off" className="space-y-3" onSubmit={e => {
          e.preventDefault();
          void send('', new FormData(e.currentTarget));
        }}>
          <p>Como testigo puedes dejar una pista privada para <strong>{receiver}</strong>. No necesitas declarar parentesco.</p>
          <p>Indica solo el sector. Omite nombres, direcciones exactas, teléfonos y fotos.</p>
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            <Choice name="province" label="Provincia del aviso" options={ECUADOR_PROVINCES} />
            <label>Cantón del aviso<input required name="canton" minLength={2} maxLength={60} className={inputStyle} /></label>
            <label>Sector aproximado<input required name="sector" minLength={2} maxLength={60} className={inputStyle} /></label>
            <Choice name="when" label="Cuándo lo viste" options={TIP_TIMES} />
            <Choice name="garment" label="Prenda visible" options={TIP_GARMENTS} />
            <Choice name="color" label="Color de la prenda" options={TIP_COLORS} />
            <label className="flex gap-2 items-start sm:col-span-2">
              <input name="consent" type="checkbox" required className="mt-1 shrink-0" />
              Autorizo el uso privado de esta pista para la revisión del equipo receptor. Se eliminará al confirmar su recepción, al retirarla o al cumplirse 24 horas.
            </label>
          </fieldset>
          <button type="submit" className={primaryStyle} disabled={busy}>
            {busy ? 'Guardando aviso…' : 'Enviar aviso privado'}
          </button>
        </form>
      ) : (
        <>
          <p role="status" ref={result} tabIndex={-1}>
            {receipt.state === 'saved' && `Guardado en la bandeja de ${receipt.receiver}. Aún no se ha confirmado la recepción.`}
            {receipt.state === 'received' && `${receipt.receiver} confirmó la recepción del aviso. Esto no confirma una intervención.`}
            {receipt.state === 'withdrawn' && 'Aviso retirado. La pista se eliminó de la bandeja.'}
          </p>
          {receipt.state === 'saved' && (
            <>
              <p>Vence el {time(receipt.expires_at)} (hora continental). Puedes consultar o retirar el aviso mientras mantengas abierta esta sección.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={actionStyle} disabled={busy} onClick={() => send('/status')}>Consultar recepción</button>
                <button type="button" className={actionStyle} disabled={busy} onClick={() => send('/withdraw')}>Retirar aviso</button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ReceiverInbox({ close }: { close: () => void }) {
  const [token, setToken] = useState('');
  const [items, setItems] = useState<PendingTip[] | null>(null);
  const [current, setCurrent] = useState<{ id: string; tip: SightingTip } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(close, 5 * 60_000);
    const hide = () => { if (document.hidden) close(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [close]);

  useEffect(() => {
    if (!current) return;
    const deadline = items?.find(item => item.id === current.id)?.expires_at;
    const remaining = deadline ? Date.parse(deadline) - Date.now() : 0;
    const timer = window.setTimeout(() => setCurrent(null), Math.min(60_000, Math.max(0, remaining)));
    return () => window.clearTimeout(timer);
  }, [current, items]);

  async function run(task: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setCurrent(null);
      setError(err instanceof Error && !(err instanceof TypeError) && !(err instanceof DOMException)
        ? err.message : 'No se pudo confirmar la operación. Actualiza la bandeja.');
    } finally {
      setBusy(false);
    }
  }

  async function refresh(key: string) {
    setCurrent(null);
    const result = await request<{ items: PendingTip[] }>('/inbox', undefined, key);
    setItems(result.items);
    setToken(key);
  }

  function open(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const purpose = new FormData(e.currentTarget).get('purpose');
    void run(async () => {
      const { tip } = await request<{ tip: SightingTip }>('/read', { id, purpose }, token);
      setCurrent({ id, tip });
    });
  }

  return (
    <div className="space-y-3">
      <p>Acceso del equipo receptor. Esta vista se cierra al ocultar la pestaña o al cabo de cinco minutos.</p>
      {error && <p role="alert">{error}</p>}
      {!items ? (
        <form autoComplete="off" className="space-y-2" onSubmit={e => {
          e.preventDefault();
          const key = String(new FormData(e.currentTarget).get('key') ?? '').trim();
          void run(() => refresh(key));
        }}>
          <label>Credencial del receptor
            <input type="password" name="key" autoComplete="off" required className={inputStyle} />
          </label>
          <button className={primaryStyle} disabled={busy}>Abrir bandeja</button>
        </form>
      ) : current ? (
        <>
          <p>{current.tip.when} · {current.tip.province}, {current.tip.canton}, {current.tip.sector}</p>
          <p>Prenda y color registrados · {current.tip.garment} · {current.tip.color}</p>
          <p>La pista se oculta al cabo de un minuto. Confirma solo después de revisarla. Esta acción informa al testigo y elimina el contenido.</p>
          <button type="button" className={primaryStyle} disabled={busy} onClick={() => run(async () => {
            await request('/acknowledge', { id: current.id }, token);
            await refresh(token);
          })}>Confirmar recepción y eliminar pista</button>
          <button type="button" className={actionStyle} disabled={busy} onClick={() => setCurrent(null)}>Volver a la bandeja</button>
        </>
      ) : (
        <>
          <p role="status">Avisos pendientes ({items.length})</p>
          <button type="button" className={actionStyle} disabled={busy} onClick={() => run(() => refresh(token))}>Actualizar bandeja</button>
          {items.map(item => (
            <form key={item.id} onSubmit={e => open(e, item.id)} className="flex flex-wrap items-end gap-2">
              <label>Aviso del {time(item.saved_at)} · Motivo de consulta
                <select className={inputStyle} name="purpose" required defaultValue="">
                  <option disabled value="">Selecciona el motivo</option>
                  <option value="triage">Revisión inicial</option>
                  <option value="followup">Seguimiento</option>
                </select>
              </label>
              <button className={actionStyle} disabled={busy}>Ver pista</button>
            </form>
          ))}
        </>
      )}
    </div>
  );
}

export default function PrivateSighting() {
  const [receiver, setReceiver] = useState('');
  const [view, setView] = useState<'witness' | 'inbox' | null>(null);
  useEffect(() => {
    let active = true;
    void request<{ enabled: boolean; receiver: string }>('/channel').then(data => {
      if (active && data.enabled && typeof data.receiver === 'string') setReceiver(data.receiver);
    }).catch(() => { /* El enlace de emergencia queda disponible sin bandeja. */ });
    return () => { active = false; };
  }, []);

  return (
    <section aria-label="Aviso privado de testigos" className="surface-panel scroll-mt-20 space-y-3 p-4 text-sm text-[var(--ink-primary)]">
      <h3 className="font-semibold text-base">¿Encontraste a un menor?</h3>
      <p>En una emergencia, <a href="tel:911" className="underline font-semibold">llama al 911</a>. Este sitio no envía una alerta al ECU 911.</p>
      {!receiver || typeof crypto.randomUUID !== 'function' ? (
        <p>La bandeja privada no está disponible. No publiques fotos ni datos del menor.</p>
      ) : view ? (
        <>
          {view === 'witness' ? <WitnessForm receiver={receiver} /> : <ReceiverInbox close={() => setView(null)} />}
          <button type="button" className={actionStyle} onClick={() => setView(null)}>
            {view === 'witness' ? 'Cerrar aviso' : 'Cerrar bandeja y salir'}
          </button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryStyle} onClick={() => setView('witness')}>Soy testigo</button>
          <button type="button" className={actionStyle} onClick={() => setView('inbox')}>Equipo receptor</button>
        </div>
      )}
    </section>
  );
}
