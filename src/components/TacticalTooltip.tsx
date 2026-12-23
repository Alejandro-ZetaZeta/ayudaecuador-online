import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface TacticalTooltipProps {
  label: string;
  title: string;
  summary: string;
  specCode?: string;
  guardrail?: string;
  align?: 'left' | 'right';
  children?: ReactNode;
}

export default function TacticalTooltip({
  label,
  title,
  summary,
  specCode,
  guardrail,
  align = 'left',
  children,
}: TacticalTooltipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={containerRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        data-inline-help
        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded px-1 py-0.5 transition-colors cursor-pointer"
      >
        {children ?? <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />}
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-2 z-50 w-72 sm:w-80 rounded-lg border border-slate-300 bg-slate-950 text-slate-100 p-3.5 shadow-xl text-left text-xs space-y-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold text-white leading-snug">{title}</div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar detalle"
              className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <p className="text-slate-300 leading-relaxed">{summary}</p>

          {specCode && (
            <div className="rounded bg-slate-900 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 break-words">
              {specCode}
            </div>
          )}

          {guardrail && (
            <div className="pt-1.5 border-t border-slate-800 text-[11px] text-amber-300 leading-snug">
              Regla táctica: {guardrail}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
