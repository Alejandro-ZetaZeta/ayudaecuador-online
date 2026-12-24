import { useEffect, useState } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { parsePacket } from '../../lib/relayPacket';
import CarriedRequests from '../CarriedRequests';
import { Button, ButtonLink, Call911, Notice } from '../design/ui';
import { carry, useRelay } from '../relay';

/** Alguien escaneó el código de otra persona: decide si lo lleva. */
function Offer({ packet }: { packet: string }) {
  const [valid, setValid] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    parsePacket(packet).then((p) => alive && setValid(p !== null), () => alive && setValid(false));
    return () => { alive = false; };
  }, [packet]);

  // Al aceptarlo, el pedido sale de la dirección: no queda en el historial ni se comparte sin querer.
  const accept = async () => {
    if (await carry(packet)) window.location.replace('#relevo');
    else setFailed(true);
  };

  if (valid === null) return <h1 className="pub-h1" tabIndex={-1}>Revisando el código…</h1>;
  if (!valid) {
    return (
      <>
        <h1 className="pub-h1" tabIndex={-1}>El código está incompleto</h1>
        <p>Escanéalo otra vez. Acércate un poco más, sin reflejos en la pantalla, y que se vea entero.</p>
        <div><ButtonLink variant="quiet" href="#relevo">Cómo funciona</ButtonLink></div>
      </>
    );
  }
  return (
    <>
      <h1 className="pub-h1" tabIndex={-1}>¿Llevas este pedido de ayuda?</h1>
      <p>Es de alguien que no tiene señal. Tu teléfono lo guarda y lo envía al equipo cuando encuentres internet.</p>
      <ul className="pub-notes">
        <li><strong>No puedes leerlo.</strong> Va cifrado, para cuidar los datos de esa persona.</li>
        <li>Casi no ocupa espacio ni gasta datos.</li>
        <li>Cuando tengas señal, vuelve a abrir esta página.</li>
      </ul>
      {failed && (
        <Notice tone="danger" icon={TriangleAlert} title="No pudimos guardarlo en este teléfono" live="alert">
          <p>Deja esta pestaña abierta y pulsa «Llevar el pedido» cuando tengas señal.</p>
        </Notice>
      )}
      <div className="pub-pair">
        <Button onClick={() => void accept()}>Llevar el pedido</Button>
        <ButtonLink variant="quiet" href="#">Ahora no</ButtonLink>
      </div>
      <p><strong>Esto no avisa al ECU 911.</strong> Si hay peligro, llamen ahora. La llamada puede funcionar sin internet.</p>
      <div><Call911 /></div>
    </>
  );
}

function HowTo() {
  const { items, delivered, serverKey } = useRelay();
  const [ready] = useState(() => Boolean(navigator.serviceWorker?.controller));
  if (items.length || delivered) {
    return (
      <>
        <h1 className="pub-h1" tabIndex={-1}>Gracias por ayudar a que llegue</h1>
        <CarriedRequests />
        {items.length > 0 && <p>¿Hay más personas sin señal? Escanea también sus códigos antes de salir.</p>}
      </>
    );
  }
  return (
    <>
      <h1 className="pub-h1" tabIndex={-1}>Pedir ayuda sin señal</h1>
      <p>Otra persona puede llevar tu pedido en su teléfono, aunque ninguno de los dos tenga internet. Llega al equipo cuando esa persona abre la página en un lugar con señal.</p>
      {!serverKey ? <Notice tone="info" title="Todavía no está disponible"><p>Abre esta página con internet para comprobarlo otra vez.</p></Notice> : (
        <>
          {ready && <Notice tone="success" icon={Check} title="Tu teléfono está listo"><p>Ya puede abrir esta página sin señal.</p></Notice>}
          <section className="pub-stack" aria-labelledby="relevo-pedir">
            <h2 className="pub-h2" id="relevo-pedir">Si necesitas ayuda</h2>
            <ol className="pub-notes">
              <li><strong>Prepárate antes.</strong> Abre esta página una vez con internet. No hay que instalar ni activar nada.</li>
              <li><strong>Sin señal, escribe tu pedido</strong> en «Necesito ayuda» y envíalo. Queda guardado en tu teléfono.</li>
              <li><strong>Pulsa «Que otra persona lo lleve».</strong> El botón sale solo cuando tu pedido no se pudo enviar. Verás un código en la pantalla.</li>
              <li><strong>Muestra el código</strong> a alguien que vaya a salir. Lo escanea con la cámara de su teléfono.</li>
            </ol>
            <div><ButtonLink href="#ayuda">Escribir mi pedido</ButtonLink></div>
          </section>
          <section className="pub-stack" aria-labelledby="relevo-llevar">
            <h2 className="pub-h2" id="relevo-llevar">Si vas a salir a donde hay señal</h2>
            <ol className="pub-notes">
              <li><strong>Escanea el código</strong> de cada persona con tu cámara y abre el enlace.</li>
              <li><strong>Pulsa «Llevar el pedido».</strong> Puedes llevar los de varias personas.</li>
              <li><strong>Cuando tengas señal,</strong> abre esta página. Los pedidos se envían solos.</li>
            </ol>
          </section>
          <section className="pub-stack" aria-labelledby="relevo-saber">
            <h2 className="pub-h2" id="relevo-saber">Qué debes saber</h2>
            <ul className="pub-notes">
              <li><strong>Quien lo lleva no puede leerlo.</strong> Va cifrado y solo lo abre el equipo. Se borra de su teléfono al entregarlo, o a los 7 días.</li>
              <li>Puedes mostrar el código a varias personas. Tu pedido no se duplica.</li>
              <li><strong>No avisa al ECU 911.</strong> Si hay peligro, llama. La llamada puede funcionar sin internet.</li>
            </ul>
          </section>
        </>
      )}
    </>
  );
}

export default function Relevo({ packet }: { packet?: string }) {
  return <div className="pub-stack pub-stack--loose pub-prose">{packet ? <Offer packet={packet} /> : <HowTo />}</div>;
}
