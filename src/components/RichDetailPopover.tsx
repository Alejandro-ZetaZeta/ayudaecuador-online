import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';
import FederatedPhoto from './FederatedPhoto';
import type { FederatedMediaRef } from '../lib/federatedMedia';

export interface RichDetailField {
  label: string;
  value: string;
}

interface RichDetailPopoverProps {
  label: string;
  title: string;
  fields: RichDetailField[];
  media?: FederatedMediaRef[] | null;
  photos?: FederatedMediaRef[] | null;
  align?: 'left' | 'right';
  children?: ReactNode;
}

export default function RichDetailPopover({
  label,
  title,
  fields,
  media,
  photos,
  align = 'left',
  children,
}: RichDetailPopoverProps) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, maxHeight: 360 });
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const popoverId = useId();
  const visibleFields = fields.filter((field) => field.value.trim().length > 0);

  const cancelClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    if (pinned) return;
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      closeTimerRef.current = null;
    }, 180);
  };

  const placePopover = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(320, window.innerWidth - 24);
    const left = align === 'right'
      ? Math.max(12, rect.right - width)
      : Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    const gap = 8;
    const margin = 12;
    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const preferBelow = spaceBelow >= 220 || spaceBelow >= spaceAbove;
    const maxHeight = Math.max(180, Math.min(420, preferBelow ? spaceBelow : spaceAbove));
    const top = preferBelow
      ? rect.bottom + gap
      : Math.max(margin, rect.top - gap - maxHeight);
    setCoords({ top, left, maxHeight });
  };

  useEffect(() => {
    if (!open) return;
    placePopover();
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
      setPinned(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };
    const onReposition = () => placePopover();
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, align]);

  useEffect(() => () => cancelClose(), []);

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center"
      onMouseEnter={() => {
        cancelClose();
        placePopover();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={label}
        onFocus={() => {
          cancelClose();
          placePopover();
          setOpen(true);
        }}
        onClick={(event) => {
          event.stopPropagation();
          cancelClose();
          placePopover();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next || !open);
            return next;
          });
        }}
        className="inline-flex min-h-[32px] items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
      >
        {children ?? (
          <>
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Datos
          </>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={title}
            onClick={(event) => event.stopPropagation()}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className="fixed z-[80] w-72 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 text-left shadow-[var(--nb-shadow-lg)] sm:w-80"
            style={{ top: coords.top, left: coords.left, maxHeight: coords.maxHeight }}
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <p className="text-sm font-semibold leading-snug text-[var(--ink-primary)]">{title}</p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setPinned(false);
                }}
                aria-label="Cerrar datos completos"
                className="rounded p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <FederatedPhoto media={media} photos={photos} alt={title} />

            <dl className="mt-2 space-y-1.5 text-xs leading-relaxed">
              {visibleFields.map((field) => (
                <div key={field.label}>
                  <dt className="inline text-[var(--ink-muted)]">{field.label}: </dt>
                  <dd className={`inline text-[var(--ink-secondary)] ${field.value.includes('http') ? 'break-words [overflow-wrap:anywhere]' : 'break-words'}`}>
                    {field.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>,
          document.body
        )}
    </span>
  );
}
