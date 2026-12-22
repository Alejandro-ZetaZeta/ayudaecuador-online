import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { openCuratorSession, readCuratorToken } from '../lib/curatorSession';

export function CuratorTokenBar() {
  const [token, setToken] = useState(() => readCuratorToken());
  const [status, setStatus] = useState<string | null>(
    readCuratorToken() ? 'Credencial de curación cargada en esta sesión.' : null
  );
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = await openCuratorSession(token);
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error || 'No se pudo validar el token.');
      return;
    }
    setStatus(token.trim() ? `Sesión de curación activa (${result.role}).` : 'Sesión de curación cerrada.');
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 flex flex-col sm:flex-row gap-2.5 sm:items-end"
    >
      <label className="flex-1 space-y-1 text-sm text-[var(--ink-secondary)]">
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
        className="min-h-[44px] px-4 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
      >
        {busy ? 'Validando...' : 'Activar credencial'}
      </button>
      {status && <p className="text-sm text-[var(--ink-secondary)] sm:basis-full">{status}</p>}
    </form>
  );
}
