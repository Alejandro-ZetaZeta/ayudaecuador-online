import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, MessageCircle, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildProvinceSheet, sheetToText, whatsAppUrl, type ProvinceSheet, type ProvinceSheetInput } from '../../lib/provinceSheet';
import { pushToast } from '../../lib/toastBus';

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
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-y border-[var(--border-hairline)] py-5"
    >
      <div className="space-y-1">
        <h3 id="hoja-title" className="text-base font-semibold text-[var(--ink-primary)]">
          Comparte la hoja de {data.province}
        </h3>
        <p className="max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">
          Vías, alertas, puntos de donación y el 911 en un solo mensaje, para quien tiene mala señal.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-11 cursor-pointer px-4"
          disabled={loading}
          onClick={() => window.open(whatsAppUrl(sheetToText(build())), '_blank', 'noopener,noreferrer')}
        >
          <MessageCircle aria-hidden="true" />
          Enviar por WhatsApp
        </Button>
        <Button variant="outline" className="h-11 cursor-pointer px-4" disabled={loading} onClick={() => void copy()}>
          <Copy aria-hidden="true" />
          Copiar
        </Button>
        <Button variant="outline" className="h-11 cursor-pointer px-4" disabled={loading} onClick={() => setPrinted(build())}>
          <Printer aria-hidden="true" />
          Imprimir
        </Button>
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
