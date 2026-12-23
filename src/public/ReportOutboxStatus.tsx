import { useRef, useState, useSyncExternalStore } from 'react';
import { Button } from './design/ui';
import { reportOutbox } from './reportOutbox';
import { MAX_AGE_MS, type OutboxItem } from './reportOutboxTypes';

const FAILURE = {
  rejected: 'El servidor rechazó el envío. Revisa los datos antes de hacer uno nuevo.',
  unreadable: 'No pudimos leer los datos guardados. Si vuelve a fallar, bórralos y completa otro formulario.',
  unconfirmed: 'No pudimos confirmar si llegó. Reintenta este mismo envío para evitar duplicados.',
};

const LABEL = {
  pending: 'Pendiente de envío',
  sending: 'Enviando…',
  failed: 'Envío sin confirmar',
  sent: 'Envío recibido',
  expired: 'Envío vencido',
};

function When({ at }: { at: number }) {
  return <time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })}</time>;
}

export function ReportEntry({ item }: { item: OutboxItem }) {
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const act = async (action: 'retry' | 'remove') => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setFailure('');
    try {
      if (action === 'retry') await reportOutbox.retry(item.key);
      else if (!await reportOutbox.remove(item.key, item.status)) setFailure('El estado cambió. Revísalo antes de borrar.');
    } catch {
      setFailure('No pudimos completar la acción. Inténtalo otra vez.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="pub-stack pub-outbox__item">
      <p className="pub-hint">{item.kind === 'ayuda' ? 'Pedido de ayuda' : 'Reporte'} · <When at={item.createdAt} /></p>
      <p className="pub-label" role="status">{LABEL[item.status]}</p>
      {item.status === 'pending' && (
        <p>Falta confirmar la entrega. Con internet, volveremos a intentarlo mientras el sitio esté abierto. Vence el <When at={item.createdAt + MAX_AGE_MS} />.</p>
      )}
      {item.status === 'sending' && <p>Espera la confirmación. No puedes cancelarlo mientras se envía.</p>}
      {item.status === 'failed' && (
        <p>{item.error === 'rejected' || item.error === 'unreadable' ? FAILURE[item.error] : FAILURE.unconfirmed} Vence el <When at={item.createdAt + MAX_AGE_MS} />.</p>
      )}
      {item.status === 'expired' && <p>No volveremos a enviarlo. Los datos y las fotos se borraron del dispositivo. Si todavía lo necesitas, completa un formulario nuevo.</p>}
      {item.status === 'sent' && item.receipt && (
        <>
          <p>Anota tu código <strong className="pub-code">{item.receipt.id}</strong> o toma una captura.</p>
          {item.receipt.noPhotos && <p><strong>No se guardaron todas las fotos.</strong> El formulario sí llegó.</p>}
          <p>La confirmación indica que llegó. El equipo puede tardar en revisarlo.</p>
        </>
      )}
      {failure && <p role="alert">{failure}</p>}
      {item.status !== 'sending' && (
        <div className="pub-pair">
          {(item.status === 'failed' || (item.status === 'pending' && item.error)) && (
            <Button variant="quiet" busy={busy} onClick={() => act('retry')}>Reintentar este envío</Button>
          )}
          <Button variant="quiet" busy={busy} onClick={() => act('remove')}>
            {item.status === 'sent' ? 'Borrar comprobante' : item.status === 'expired' ? 'Borrar aviso' : 'Cancelar y borrar este envío'}
          </Button>
        </div>
      )}
    </div>
  );
}

export default function ReportOutboxStatus() {
  const { items, storageError } = useSyncExternalStore(reportOutbox.subscribe, reportOutbox.getSnapshot);
  if (!items.length && !storageError) return null;
  const pending = items.filter(item => item.status === 'pending' || item.status === 'sending').length;
  const sent = items.filter(item => item.status === 'sent').length;
  const failed = items.length - pending - sent;
  const summary = [
    pending && (pending === 1 ? '1 pendiente' : pending + ' pendientes'),
    sent && (sent === 1 ? '1 recibido' : sent + ' recibidos'),
    failed && (failed === 1 ? '1 sin confirmar' : failed + ' sin confirmar'),
  ].filter(Boolean).join(' · ');

  return (
    <div className="pub-outbox">
      {storageError && <p role="status">No pudimos consultar los envíos de este dispositivo. Vuelve a abrir el sitio para comprobar su estado.</p>}
      {!!items.length && (
        <details>
          <summary><strong>Mis envíos</strong> · <span role="status">{summary}</span></summary>
          <ul>{items.map(item => <li key={item.key}><ReportEntry item={item} /></li>)}</ul>
        </details>
      )}
    </div>
  );
}
