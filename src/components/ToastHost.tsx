import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastRecord } from '../lib/toastBus';

const TONE_CLASS: Record<ToastRecord['tone'], string> = {
  info: 'border-[var(--border-hairline)]',
  success: 'border-[var(--accent)]',
  warning: 'border-[var(--border-strong)]',
  error: 'border-[var(--destructive)]',
};

export default function ToastHost() {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  useEffect(() => subscribeToasts(setToasts), []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((toast) =>
      window.setTimeout(() => dismissToast(toast.id), toast.durationMs)
    );
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [toasts]);

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto rounded-lg border bg-[var(--surface-elevated)] px-3.5 py-3 shadow-[var(--nb-shadow-md)] ${TONE_CLASS[toast.tone]}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold leading-snug text-[var(--ink-primary)]">{toast.title}</p>
              {toast.detail && (
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{toast.detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Descartar notificación"
              className="shrink-0 rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
