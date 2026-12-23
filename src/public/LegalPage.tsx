import type { ReactNode } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { Notice } from './design/ui';
import { esProvisional, LEGAL } from './legal';

export interface LegalSection { id: string; title: string; body: ReactNode }

/** La app enruta por hash: un enlace «#seccion» abriría el panel. Por eso el índice mueve la página sin tocar la dirección. */
function goTo(id: string) {
  const heading = document.getElementById(id);
  heading?.scrollIntoView({ block: 'start' });
  heading?.focus({ preventScroll: true });
}

export function Items({ children }: { children: ReactNode }) {
  return <ul style={{ display: 'grid', gap: 'var(--pub-s2)', listStyle: 'disc', paddingLeft: '1.25rem' }}>{children}</ul>;
}

export default function LegalPage({ title, lead, summary, sections }: {
  title: string; lead: string; summary: ReactNode[]; sections: LegalSection[];
}) {
  return (
    <div className="pub-about">
      <div className="pub-stack">
        <h1 className="pub-h1" tabIndex={-1}>{title}</h1>
        <p className="pub-about__lead">{lead}</p>
        <p className="pub-soft">Versión {LEGAL.version}, escrita el {LEGAL.redactado}. Vigente desde: {LEGAL.vigencia}.</p>
        {esProvisional() && (
          <div className="pub-prose">
            <Notice tone="warn" icon={TriangleAlert} title="Versión provisional">
              <p>Falta la revisión de un abogado y completar los datos que dicen «por confirmar». Describe lo que la app hace hoy. Si tienes dudas, escribe a {LEGAL.correo}.</p>
            </Notice>
          </div>
        )}
      </div>

      <section aria-labelledby="legal-resumen">
        <h2 className="pub-h2" id="legal-resumen">En resumen</h2>
        <ul className="pub-bullets pub-prose">
          {summary.map((item, i) => (
            <li key={i}><Check size={20} strokeWidth={2.5} aria-hidden="true" /><span>{item}</span></li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="legal-indice">
        <h2 className="pub-h2" id="legal-indice">Índice</h2>
        <ol>
          {sections.map((s, i) => (
            <li key={s.id}>
              <button type="button" className="pub-link" style={{ textAlign: 'left' }} onClick={() => goTo(s.id)}>{i + 1}. {s.title}</button>
            </li>
          ))}
        </ol>
      </section>

      {sections.map((s, i) => (
        <section key={s.id} aria-labelledby={s.id}>
          <h2 className="pub-h2" id={s.id} tabIndex={-1} style={{ scrollMarginTop: 'calc(var(--pub-header) + 1rem)' }}>{i + 1}. {s.title}</h2>
          <div className="pub-stack pub-prose">{s.body}</div>
        </section>
      ))}
    </div>
  );
}
