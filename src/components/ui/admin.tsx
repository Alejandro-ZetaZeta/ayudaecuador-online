import {
  useEffect, useId, useRef, useState,
  type CSSProperties, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown, CircleAlert, CircleCheck, Clock, Info, X, type LucideIcon } from 'lucide-react';
import { Field } from '../../public/design/ui';

export { Button, ButtonLink, Field, FieldError, LoadError, Notice, OutLink, Skeleton } from '../../public/design/ui';

/** Título de la vista. Lo pinta el armazón (App.tsx): las vistas empiezan en <Section>. */
export function PageHeader({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="adm-head">
      <div>
        <h1 className="pub-h1" tabIndex={-1}>{title}</h1>
        {lead && <p className="adm-head__lead">{lead}</p>}
      </div>
      {actions && <div className="adm-actions">{actions}</div>}
    </div>
  );
}

/** Pila vertical de secciones de una vista. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="adm-page">{children}</div>;
}

export function Section({
  title, hint, actions, id, children,
}: { title?: ReactNode; hint?: ReactNode; actions?: ReactNode; id?: string; children?: ReactNode }) {
  const auto = useId();
  return (
    <section className="adm-section" id={id} aria-labelledby={title ? auto : undefined}>
      {(title || hint || actions) && (
        <div className="adm-section__head">
          <div>
            {title && <h2 className="pub-h2" id={auto}>{title}</h2>}
            {hint && <p className="adm-section__hint">{hint}</p>}
          </div>
          {actions && <div className="adm-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tabs<T extends string>({
  label, tabs, value, onChange,
}: { label: string; tabs: readonly { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="adm-tabs">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          className="adm-tab"
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!step) return;
            const next = (i + step + tabs.length) % tabs.length;
            onChange(tabs[next].id);
            (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
          }}
        >
          {t.label}{t.count !== undefined && ` (${t.count})`}
        </button>
      ))}
    </div>
  );
}

/** Fila de filtros o búsqueda. Mete dentro TextField, SelectField y Button. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="adm-bar">{children}</div>;
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="adm-actions">{children}</div>;
}

export type Tone = 'neutral' | 'info' | 'success' | 'warn' | 'danger';
const TONE_ICON: Record<Tone, LucideIcon | null> = { neutral: null, info: Info, success: CircleCheck, warn: Clock, danger: CircleAlert };

/** Estado con icono y palabra, nunca solo con color. */
export function Status({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) {
  const Icon = icon ?? TONE_ICON[tone];
  return <span className={`adm-state adm-state--${tone}`}>{Icon && <Icon aria-hidden="true" strokeWidth={2.25} />}{children}</span>;
}

export function List({ children, label }: { children: ReactNode; label?: string }) {
  return <ul className="adm-list" aria-label={label}>{children}</ul>;
}

/** Fila: título y lo indispensable a la vista. Lo demás va en `children` y se abre al tocar. */
export function Row({
  title, meta, aside, actions, children, defaultOpen = false, id, open: controlled, onToggle,
}: {
  title: ReactNode; meta?: ReactNode; aside?: ReactNode;
  /** Botones siempre visibles bajo el título. */
  actions?: ReactNode;
  children?: ReactNode; defaultOpen?: boolean; id?: string;
  /** Para que solo una fila esté abierta a la vez. */
  open?: boolean; onToggle?: () => void;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const panel = useId();
  const text = (
    <>
      <span className="adm-row__text">
        <span className="adm-row__title">{title}</span>
        {meta && <span className="adm-row__meta">{meta}</span>}
      </span>
      {aside && <span className="adm-row__aside">{aside}</span>}
    </>
  );
  return (
    <li className="adm-row" id={id}>
      {children ? (
        <button type="button" className="adm-row__head" aria-expanded={open} aria-controls={panel} onClick={onToggle ?? (() => setOwn(!open))}>
          {text}
          <ChevronDown size={22} className="adm-row__chevron" aria-hidden="true" />
        </button>
      ) : <div className="adm-row__head">{text}</div>}
      {actions && <div className="adm-actions" style={{ paddingBottom: 'var(--pub-s3)' }}>{actions}</div>}
      {children && open && <div className="adm-row__detail" id={panel}>{children}</div>}
    </li>
  );
}

/** Información secundaria, plegada. */
export function More({ summary, children, defaultOpen }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="adm-more" open={defaultOpen}>
      <summary>{summary}<ChevronDown size={22} className="adm-row__chevron" aria-hidden="true" /></summary>
      <div className="adm-more__body">{children}</div>
    </details>
  );
}

/** Pares nombre y valor. Omite los valores vacíos. */
export function Facts({ items }: { items: (readonly [ReactNode, ReactNode] | false | null | undefined)[] }) {
  return (
    <dl className="adm-facts">
      {items.map((it, i) => (it && it[1] !== null && it[1] !== undefined && it[1] !== false && it[1] !== '' ? <div key={i}><dt>{it[0]}</dt><dd>{it[1]}</dd></div> : null))}
    </dl>
  );
}

/** Tabla en pantallas grandes; en el teléfono cada fila se apila con el nombre de la columna. */
export function DataTable<T>({
  label, columns, rows, rowKey,
}: { label: string; columns: { head: string; cell: (row: T) => ReactNode }[]; rows: readonly T[]; rowKey: (row: T, i: number) => string }) {
  return (
    <table className="adm-table" aria-label={label}>
      <thead><tr>{columns.map((c) => <th key={c.head} scope="col">{c.head}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={rowKey(r, i)}>{columns.map((c) => <td key={c.head} data-label={c.head}>{c.cell(r)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** Lista vacía: dice qué falta y qué hacer. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="adm-empty">
      <p className="adm-empty__title">{title}</p>
      {children && <p className="pub-soft pub-prose">{children}</p>}
      {action}
    </div>
  );
}

interface Common { label: string; hint?: string; error?: string }

export function TextField({ label, hint, error, className = '', ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return <Field label={label} hint={hint} error={error}>{(p) => <input {...rest} {...p} className={`pub-input ${className}`} />}</Field>;
}

export function TextAreaField({ label, hint, error, className = '', ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Field label={label} hint={hint} error={error}>{(p) => <textarea rows={4} {...rest} {...p} className={`pub-input ${className}`} />}</Field>;
}

export function SelectField({ label, hint, error, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(p) => (
        <div className="pub-select">
          <select {...rest} {...p} className="pub-input">{children}</select>
          <ChevronDown size={20} aria-hidden="true" />
        </div>
      )}
    </Field>
  );
}

export function Check({ label, ...rest }: { label: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className="adm-check"><input type="checkbox" {...rest} /><span>{label}</span></label>;
}

/** Elegir una opción corta entre pocas (filtros). */
export function Choices<T extends string>({
  label, options, value, onChange,
}: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="adm-choices">
      {options.map((o) => (
        <button key={o.id} type="button" className="adm-choice" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Rejilla de campos. `two` pone dos por fila; <div className="adm-wide"> ocupa todo el ancho. */
export function Fields({ two, children }: { two?: boolean; children: ReactNode }) {
  return <div className={`adm-fields${two ? ' adm-fields--two' : ''}`}>{children}</div>;
}

/** Ventana nativa: el foco queda dentro y vuelve al botón que la abrió. `side` la pega a la derecha. */
export function Dialog({
  open, onClose, title, width, side, footer, children,
}: { open: boolean; onClose: () => void; title: string; width?: string; side?: boolean; footer?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!open || !d) return;
    if (!d.open) {
      opener.current = document.activeElement;
      d.showModal();
    }
    // React quita la ventana sin cerrarla, así que el navegador no devuelve el foco por su cuenta.
    return () => {
      const back = opener.current;
      if (document.activeElement === document.body && back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={`adm-dialog${side ? ' adm-dialog--side' : ''}`}
      style={width ? ({ '--w': width } as CSSProperties) : undefined}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="adm-dialog__head">
        <h2 className="pub-h2" id={id}>{title}</h2>
        <button type="button" className="adm-icon" aria-label="Cerrar" onClick={onClose}><X size={24} aria-hidden="true" /></button>
      </div>
      <div className="adm-dialog__body">{children}</div>
      {footer && <div className="adm-dialog__foot">{footer}</div>}
    </dialog>
  );
}

/** Copia un texto y lo confirma en el mismo botón. */
export function CopyButton({ value, children }: { value: string; children: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  return (
    <button
      type="button"
      className="pub-link"
      onClick={() => {
        navigator.clipboard.writeText(value).then(() => setState('ok'), () => setState('fail'));
        window.setTimeout(() => setState('idle'), 1800);
      }}
    >
      <span aria-live="polite">{state === 'ok' ? 'Copiado' : state === 'fail' ? 'No se pudo copiar' : children}</span>
    </button>
  );
}
