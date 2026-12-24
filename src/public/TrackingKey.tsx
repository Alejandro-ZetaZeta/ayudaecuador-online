import { useEffect, useId, useRef, useState } from 'react';
import { Button, ButtonLink } from './design/ui';
import { formatTrackingKey } from './tracking';

export function TrackingKey({ secret, pending = false }: { secret: string; pending?: boolean }) {
  const [visible, setVisible] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const version = useRef(0);

  useEffect(() => {
    version.current += 1;
    setVisible(false);
    setCopy('idle');
    return () => { version.current += 1; };
  }, [secret]);

  const copyKey = async () => {
    const current = version.current;
    try {
      await navigator.clipboard.writeText(formatTrackingKey(secret));
      if (current === version.current) setCopy('copied');
    } catch {
      if (current !== version.current) return;
      setCopy('manual');
      input.current?.focus();
      input.current?.select();
    }
  };

  return (
    <section className="pub-stack" aria-label="Clave privada del pedido">
      <h2 className="pub-h2">Tu clave privada</h2>
      <p>{pending ? 'Anota la clave ahora. Cuando se envíe tu pedido, anota también el código que recibas.' : 'Anota la clave antes de salir de esta pantalla. Para consultar el estado necesitas el código y la clave.'}</p>
      <p className="pub-hint">Quien tenga el código y la clave puede consultar el estado. Guárdalos en privado. No podemos recuperar tu clave.</p>
      <div><Button variant="quiet" compact aria-expanded={visible} aria-controls={id} onClick={() => { setVisible(!visible); setCopy('idle'); }}>{visible ? 'Ocultar mi clave' : 'Mostrar mi clave'}</Button></div>
      <div id={id} hidden={!visible}>
        {visible && <div className="pub-stack">
          <label className="pub-label" htmlFor={`${id}-value`}>Clave privada para anotar</label>
          <textarea rows={3} className="pub-input pub-tracking-key" id={`${id}-value`} ref={input} readOnly value={formatTrackingKey(secret)} autoComplete="off" autoCapitalize="none" spellCheck={false} onFocus={(event) => event.currentTarget.select()} />
          <div><Button variant="quiet" compact onClick={() => void copyKey()}>Copiar clave</Button></div>
          <div role="status" aria-live="polite">
            {copy === 'copied' && <p>Clave copiada. Guárdala en un lugar privado.</p>}
            {copy === 'manual' && <p>No pudimos copiarla. La clave está seleccionada: mantén pulsado el campo y elige Copiar, o anótala a mano.</p>}
          </div>
        </div>}
      </div>
      {!pending && visible && <div><ButtonLink variant="quiet" href="#seguimiento">Consultar mi pedido</ButtonLink></div>}
    </section>
  );
}
