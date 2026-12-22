import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HelpCircle, MoreVertical, X } from 'lucide-react';

/**
 * Accessible popover tooltip (works on hover, focus, and mobile tap).
 * Uses Paper/Sepia/Charcoal CSS variables and closes cleanly on Escape or outside click.
 */
export function InfoTooltip({
  text,
  title,
  label = 'Más información',
  align = 'center',
}: {
  text: string;
  title?: string;
  label?: string;
  align?: 'left' | 'center' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center justify-center w-5 h-5 rounded-md text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`absolute bottom-full mb-2 z-50 w-64 max-w-[78vw] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3 shadow-lg text-left ${alignClass}`}
        >
          {title && (
            <span className="block text-xs font-semibold text-[var(--ink-primary)] mb-1">
              {title}
            </span>
          )}
          <span className="block text-[11px] leading-relaxed text-[var(--ink-secondary)] font-normal">
            {text}
          </span>
        </span>
      )}
    </span>
  );
}

export interface ActionMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * Compact composite dropdown menu for widgets, cards, and studio actions.
 */
export function ActionMenu({
  label = 'Acciones',
  items,
  trigger,
  align = 'right',
}: {
  label?: string;
  items: ActionMenuItem[];
  trigger?: ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="min-h-[34px] min-w-[34px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
      >
        {trigger || <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" />}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute top-full mt-1.5 z-50 w-56 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-lg py-1.5 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                item.onSelect();
              }}
              className={`w-full px-3 py-2 text-left text-xs flex items-start gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                item.danger
                  ? 'text-rose-700 dark:text-rose-300 hover:bg-rose-500/10'
                  : 'text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {item.icon && <span className="mt-0.5 shrink-0">{item.icon}</span>}
              <span className="min-w-0">
                <span className="block font-medium">{item.label}</span>
                {item.description && (
                  <span className="block text-[10px] text-[var(--ink-muted)] mt-0.5">
                    {item.description}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Accessible detail modal for manuals, architecture node inspectors, and report previews.
 */
export function DetailModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${maxWidth} max-h-[88dvh] flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-2xl overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <h3 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[var(--ink-secondary)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm text-[var(--ink-primary)]">
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
