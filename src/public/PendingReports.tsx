import { useState } from 'react';
import { Check, Clock, TriangleAlert } from 'lucide-react';
import { Button, Notice } from './design/ui';
import { saveDraft } from './views/ReportForm';
import { authorizePending, readPending, removePending, sendPending, usePending, type PendingReport } from './pending';

const when = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Item({ item, sending }: { item: PendingReport; sending: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const name = item.kind === 'ayuda' ? 'pedido de ayuda' : 'reporte';

  const act = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      await action();
    } catch {
      setFailure('No se pudo completar la acción. Revisa el almacenamiento del navegador y vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  };
  const forget = () => void act(() => removePending(item.key));

  const fix = async () => {
    const p = await readPending(item.key);
    const text = (k: string) => (typeof p[k] === 'string' ? p[k] as string : '');
    const at = typeof p.latitude === 'number' && typeof p.longitude === 'number' ? { lat: p.latitude, lng: p.longitude, accuracy: 0 } : null;
    const saved = saveDraft(item.kind, { topic: text('topic'), province: text('province'), place: text('place'), details: text('details'), phone: text('phone'), at });
    if (!saved) {
      setFailure('No pudimos abrir el borrador. Conservamos el envío en este teléfono.');
      return;
    }
    await removePending(item.key);
    window.location.hash = item.kind === 'ayuda' ? 'ayuda' : 'reportar';
    window.location.reload();
  };

  const warning = failure && <p role="alert">{failure}</p>;
  if (item.sent) {
    return (
      <Notice tone="success" icon={Check} title={`Tu ${name} ya llegó`} live="status">
        <p>Tu código: <strong>{item.sent.id}</strong>. Anótalo.</p>
        {item.sent.no_photos && <p>Las fotos no se guardaron. Lo que escribiste sí llegó.</p>}
        <div><Button variant="quiet" compact busy={busy} onClick={forget}>Ya lo anoté</Button></div>
        {warning}
      </Notice>
    );
  }
  if (item.expired || item.unreadable) {
    return (
      <Notice tone="warn" icon={TriangleAlert} title={item.expired ? `Venció tu ${name}` : `No pudimos leer tu ${name}`} live="status">
        <p>{item.expired ? 'Pasaron 24 horas. Borramos el contenido del dispositivo.' : 'No podemos enviarlo desde este dispositivo.'} Si aún lo necesitas, llena un formulario nuevo.</p>
        <div><Button variant="quiet" compact busy={busy} onClick={forget}>{item.expired ? 'Borrar aviso' : 'Borrar envío'}</Button></div>
        {warning}
      </Notice>
    );
  }
  return (
    <Notice
      tone={item.error ? 'danger' : 'warn'}
      icon={item.error ? TriangleAlert : Clock}
      title={item.error ? `No se pudo enviar tu ${name}` : `Falta confirmar la entrega de tu ${name}`}
      live="status"
    >
      {item.error ? (
        <p>{item.error} Corrígelo y envíalo otra vez. Tendrás que elegir las fotos de nuevo.</p>
      ) : (
        <>
          <p>Guardado el {when.format(new Date(item.saved_at))}. Vence en 24 horas desde que lo guardaste.</p>
          {item.needsConsent
            ? <p>Este envío quedó pendiente en una versión anterior. Autoriza que se conserve cifrado en este dispositivo y se envíe al volver la señal.</p>
            : <p>Volveremos a intentarlo cuando haya señal y la página esté abierta.</p>}
        </>
      )}
      {confirming && !sending ? (
        <>
          <p>Borrar la copia local no retira un envío que el equipo ya recibió.</p>
          <div className="pub-pair">
            <Button variant="quiet" compact busy={busy} onClick={forget}>Sí, borrar y detener reintentos</Button>
            <Button variant="quiet" compact onClick={() => setConfirming(false)}>No borrar</Button>
          </div>
        </>
      ) : (
        <div className="pub-pair">
          {item.error ? (
            <Button variant="quiet" compact busy={busy} onClick={() => void act(fix)}>Corregir</Button>
          ) : item.needsConsent ? (
            <Button variant="quiet" compact disabled={sending || busy} onClick={() => void act(() => authorizePending(item.key))}>Autorizar y enviar</Button>
          ) : (
            <Button variant="quiet" compact busy={sending || busy} onClick={() => void act(sendPending)}>{sending ? 'Enviando…' : 'Enviar ahora'}</Button>
          )}
          {!sending && !busy && <Button variant="quiet" compact onClick={() => setConfirming(true)}>Borrar</Button>}
        </div>
      )}
      {warning}
    </Notice>
  );
}

export default function PendingReports() {
  const { items, sending, storageError } = usePending();
  if (!items.length && !storageError) return null;
  return (
    <section className="pub-stack" aria-label="Lo que enviaste" style={{ marginBottom: 'var(--pub-s4)' }}>
      {storageError && (
        <Notice tone="warn" title="No pudimos consultar todos los envíos guardados" live="status">
          <p>Revisa el almacenamiento del navegador. Si tienes el sitio abierto en otras pestañas, ciérralas y vuelve a intentarlo.</p>
        </Notice>
      )}
      {items.map((i) => <Item key={i.key} item={i} sending={sending} />)}
    </section>
  );
}
