import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { createAuthSessionGate } from '../lib/authSessionGate';
import { openCuratorSession, readCuratorSession, readCuratorToken } from '../lib/curatorSession';
import { pushToast } from '../lib/toastBus';

export function CuratorTokenBar({
  onSessionChange,
}: {
  onSessionChange?: (session: { authenticated: boolean; role: string }) => void;
}) {
  const [token, setToken] = useState(() => readCuratorToken());
  const [status, setStatus] = useState<string | null>(
    readCuratorToken() ? 'Credencial de curación cargada en esta sesión.' : null
  );
  const [busy, setBusy] = useState(false);
  const gateRef = useRef(createAuthSessionGate());
  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useEffect(() => {
    const generation = gateRef.current.begin();
    const controller = new AbortController();
    void readCuratorSession(controller.signal).then((session) => {
      if (!gateRef.current.isCurrent(generation)) return;
      onSessionChangeRef.current?.(session);
      if (session.authenticated) setStatus(`Sesión de curación activa (${session.role}).`);
    });
    return () => {
      controller.abort();
      gateRef.current.invalidate();
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const generation = gateRef.current.invalidate();
    setBusy(true);
    try {
      const result = await openCuratorSession(token);
      if (!gateRef.current.isCurrent(generation)) return;
      if (!result.ok) {
        setStatus(result.error || 'No se pudo validar el token.');
        onSessionChangeRef.current?.({ authenticated: false, role: 'public' });
        pushToast({
          title: 'No se pudo abrir la sesión de curador',
          detail: result.error || 'Revisa el token e inténtalo de nuevo.',
          tone: 'error',
        });
        return;
      }
      const session = await readCuratorSession();
      if (!gateRef.current.isCurrent(generation)) return;
      onSessionChangeRef.current?.(session);
      const nextStatus = token.trim()
        ? `Sesión de curación activa (${result.role || session.role}).`
        : 'Sesión de curación cerrada.';
      setStatus(nextStatus);
      pushToast({
        title: token.trim() ? 'Sesión de curador activa' : 'Sesión de curador cerrada',
        detail: nextStatus,
        tone: 'success',
      });
    } finally {
      if (gateRef.current.isCurrent(generation)) setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:items-end"
    >
      <label className="flex-1 min-w-[16rem] space-y-1 text-sm text-[var(--ink-secondary)]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
          <KeyRound className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          Token de curador
        </span>
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Pega el token; el rol del selector visual ya no autoriza"
          className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)]"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="min-h-[44px] px-4 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
      >
        {busy ? 'Validando...' : 'Activar credencial'}
      </button>
      {status && <p className="text-sm text-[var(--ink-secondary)] sm:basis-full">{status}</p>}
    </form>
  );
}
