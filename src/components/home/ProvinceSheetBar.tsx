import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, MessageCircle, Printer } from 'lucide-react';
import { buildProvinceSheet, sheetToText, whatsAppUrl, type ProvinceSheet, type ProvinceSheetInput } from '../../lib/provinceSheet';
import { pushToast } from '../../lib/toastBus';
import { Button } from '../../public/design/ui';

/** Resumen de una provincia para quien no puede abrir la app: mensaje, texto copiado o papel. */
export default function ProvinceSheetBar({
  loading,
  ...data
}: Omit<ProvinceSheetInput, 'now' | 'siteUrl'> & {
  /** Mientras llegan vías y alertas no se envía nada, para no repartir una hoja incompleta. */
  loading: boolean;
}) {
  const [printed, setPrinted] = useState<ProvinceSheet | null>(null);
  const build = () => buildProvinceSheet({ ...data, now: new Date(), siteUrl: window.location.origin });

  useEffect(() => {
    if (!printed) return;
    const done = () => setPrinted(null);
    document.body.classList.add('printing-sheet');
    window.addEventListener('afterprint', done);
    window.print();
    return () => {
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-sheet');
    };
  }, [printed]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sheetToText(build()));
      pushToast({ title: 'Hoja copiada', detail: 'Pégala en un mensaje o correo.', tone: 'success' });
    } catch {
      pushToast({ title: 'No se pudo copiar', detail: 'Usa WhatsApp o Imprimir.', tone: 'error' });
    }
  };

  return (
    <section
      aria-labelledby="hoja-title"
      className="pub-provincia__share"
    >
      <div className="pub-stack">
        <h2 id="hoja-title" className="pub-h2">Comparte la hoja de {data.province}</h2>
        <p className="pub-prose pub-soft">
          Vías, alertas, puntos de donación y el 911 en un solo mensaje, para quien tiene mala señal.
        </p>
      </div>
      <div className="pub-provincia__actions">
        <Button
          icon={MessageCircle}
          busy={loading}
          onClick={() => !loading && window.open(whatsAppUrl(sheetToText(build())), '_blank', 'noopener,noreferrer')}
        >
          Enviar por WhatsApp
        </Button>
        <Button variant="quiet" icon={Copy} busy={loading} onClick={() => !loading && void copy()}>Copiar</Button>
        <Button variant="quiet" icon={Printer} busy={loading} onClick={() => !loading && setPrinted(build())}>Imprimir</Button>
      </div>

      {printed &&
        createPortal(
          <article className="print-sheet">
            <h1>{printed.title}</h1>
            <p>{printed.issued}</p>
            <p className="print-sheet-emergency">{printed.emergency}</p>
            {printed.sections.map((section) => (
              <section key={section.title}>
                <h2>{section.title}</h2>
                {section.items.length > 0 && (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                <p>{section.note}</p>
              </section>
            ))}
            <p>{printed.footer}</p>
          </article>,
          document.body
        )}
    </section>
  );
}
