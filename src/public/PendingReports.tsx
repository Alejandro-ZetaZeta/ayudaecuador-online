import { useState } from 'react';
import { Check, Clock, TriangleAlert } from 'lucide-react';
import { Button, Notice } from './design/ui';
import { saveDraft } from './views/ReportForm';
import { removePending, sendPending, usePending, type PendingReport } from './pending';

const when = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Item({ item, sending }: { item: PendingReport; sending: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const name = item.kind === 'ayuda' ? 'pedido de ayuda' : 'reporte';
  const forget = () => void removePending(item.key).catch(() => {});

  /** Vuelve al formulario con lo escrito. Las fotos hay que elegirlas otra vez. */
  const fix = async () => {
    const p = item.payload ?? {};
    const text = (k: string) => (typeof p[k] === 'string' ? p[k] as string : '');
    const at = typeof p.latitude === 'number' && typeof p.longitude === 'number' ? { lat: p.latitude, lng: p.longitude, accuracy: 0 } : null;
    saveDraft(item.kind, { topic: text('topic'), province: text('province'), place: text('place'), details: text('details'), phone: text('phone'), at });
    await removePending(item.key).catch(() => {});
    window.location.hash = item.kind === 'ayuda' ? 'ayuda' : 'reportar';
    window.location.reload();
  };

  if (item.sent) {
    return (
      <Notice tone="success" icon={Check} title={`Tu ${name} ya llegó`} live="status">
        <p>Tu código: <strong>{item.sent.id}</strong>. Anótalo.</p>
        {item.sent.tracking_enabled && (
          <p>Para consultar tu pedido desde el inicio también necesitas la clave privada que se mostró al pedir ayuda.</p>
        )}
        {item.sent.no_photos && <p>Las fotos no se guardaron. Lo que escribiste sí llegó.</p>}
        <div><Button variant="quiet" compact onClick={forget}>Ya lo anoté</Button></div>
      </Notice>
    );
  }
  return (
    <Notice
      tone={item.error ? 'danger' : 'warn'}
      icon={item.error ? TriangleAlert : Clock}
      title={item.error ? `No se pudo enviar tu ${name}` : `Tu ${name} todavía no se envió`}
      live="status"
    >
      <p>
        {item.error
          ? `${item.error} Corrígelo y envíalo otra vez. Tendrás que elegir las fotos de nuevo.`
          : `Lo guardamos en este teléfono el ${when.format(new Date(item.saved_at))}. Se enviará al volver la señal, con esta página abierta.`}
      </p>
      {confirming ? (
        <div className="pub-pair">
          <Button variant="quiet" compact onClick={forget}>Sí, borrar sin enviar</Button>
          <Button variant="quiet" compact onClick={() => setConfirming(false)}>No borrar</Button>
        </div>
      ) : (
        <div className="pub-pair">
          {item.error && <Button variant="quiet" compact onClick={() => void fix()}>Corregir</Button>}
          {!item.error && <Button variant="quiet" compact busy={sending} onClick={() => void sendPending()}>{sending ? 'Enviando…' : 'Enviar ahora'}</Button>}
          {!sending && <Button variant="quiet" compact onClick={() => setConfirming(true)}>Borrar</Button>}
        </div>
      )}
    </Notice>
  );
}

/** Lo que espera en el teléfono se ve en todas las páginas: nadie debe creer que ya llegó. */
export default function PendingReports() {
  const { items, sending } = usePending();
  if (!items.length) return null;
  return <section className="pub-stack" aria-label="Lo que enviaste" style={{ marginBottom: 'var(--pub-s4)' }}>{items.map((i) => <Item key={i.key} item={i} sending={sending} />)}</section>;
}
