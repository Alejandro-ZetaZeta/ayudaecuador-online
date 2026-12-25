import { useState } from 'react';
import { Check, Send, TriangleAlert } from 'lucide-react';
import { Button, Notice } from './design/ui';
import { dismissDelivered, dropCarried, sendCarried, useRelay } from './relay';

const orders = (n: number) => (n === 1 ? '1 pedido de ayuda' : `${n} pedidos de ayuda`);

/** Pedidos de otras personas que este teléfono lleva. Se ve en todas las páginas para que nadie los olvide. */
export default function CarriedRequests() {
  const { items, delivered, sending } = useRelay();
  const [confirming, setConfirming] = useState(false);
  const waiting = items.filter((i) => !i.bad).length;
  const bad = items.length - waiting;
  if (!items.length && !delivered) return null;
  return (
    <section className="pub-stack" aria-label="Pedidos que llevas" style={{ marginBottom: 'var(--pub-s4)' }}>
      {delivered > 0 && (
        <Notice tone="success" icon={Check} title={`Entregaste ${orders(delivered)}`} live="status">
          <p>El equipo ya lo{delivered > 1 && 's'} recibió. Gracias por llevarlo{delivered > 1 && 's'}.</p>
          <div><Button variant="quiet" compact onClick={dismissDelivered}>Entendido</Button></div>
        </Notice>
      )}
      {items.length > 0 && (
        <Notice
          tone={waiting ? 'warn' : 'danger'}
          icon={waiting ? Send : TriangleAlert}
          title={waiting ? `Llevas ${orders(waiting)} de otra${waiting > 1 ? 's personas' : ' persona'}` : `No se pudo entregar ${orders(bad)}`}
          live="status"
        >
          {waiting > 0 && <p>Se {waiting > 1 ? 'enviarán solos' : 'enviará solo'} cuando tengas señal, con esta página abierta.</p>}
          {bad > 0 && <p>{waiting > 0 && `Otro${bad > 1 ? `s ${bad}` : ''} no se pudo entregar. `}El código llegó dañado. Si puedes, pide que te lo pasen otra vez.</p>}
          {confirming ? (
            <div className="pub-pair">
              <Button variant="quiet" compact onClick={() => { setConfirming(false); dropCarried(); }}>Sí, borrar</Button>
              <Button variant="quiet" compact onClick={() => setConfirming(false)}>Seguir llevando</Button>
            </div>
          ) : (
            <div className="pub-pair">
              {waiting > 0 && <Button variant="quiet" compact busy={sending} onClick={() => void sendCarried()}>{sending ? 'Entregando…' : 'Entregar ahora'}</Button>}
              {!sending && <Button variant="quiet" compact onClick={() => setConfirming(true)}>Dejar de llevar</Button>}
            </div>
          )}
        </Notice>
      )}
    </section>
  );
}
