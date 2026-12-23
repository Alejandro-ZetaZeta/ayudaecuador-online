import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createAuthSessionGate } from '../lib/authSessionGate';
import { openCuratorSession, readCuratorSession, readCuratorToken } from '../lib/curatorSession';
import { Button, Status, TextField, Toolbar } from './ui/admin';

export const ROLE_NAMES: Record<string, string> = {
  super_admin: 'Administración',
  coordinator: 'Coordinación',
  official_media: 'Medio oficial',
  field_reporter: 'Reportero de campo',
  center_admin: 'Gestor de centro',
  public: 'Público',
};

export function CuratorTokenBar({
  onSessionChange,
}: {
  onSessionChange?: (session: { authenticated: boolean; role: string }) => void;
}) {
  const [token, setToken] = useState(() => readCuratorToken());
  const [active, setActive] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  // Entrar o salir invalida la consulta inicial que siga en camino.
  const gate = useRef(createAuthSessionGate());

  useEffect(() => {
    const generation = gate.current.begin();
    const abort = new AbortController();
    void readCuratorSession(abort.signal).then((session) => {
      if (!gate.current.isCurrent(generation)) return;
      onSessionChange?.(session);
      if (session.authenticated) setActive(session.role);
    });
    return () => {
      abort.abort();
      gate.current.invalidate();
    };
  }, [onSessionChange]);

  async function open(next: string) {
    if (busy) return;
    const generation = gate.current.invalidate();
    setBusy(true);
    setError(undefined);
    setMessage(null);
    try {
      const result = await openCuratorSession(next);
      if (!gate.current.isCurrent(generation)) return;
      if (!result.ok) {
        setError(result.error || 'No pudimos comprobar la credencial.');
        setActive(null);
        onSessionChange?.({ authenticated: false, role: 'public' });
        return;
      }
      const session = await readCuratorSession();
      if (!gate.current.isCurrent(generation)) return;
      onSessionChange?.(session);
      setActive(next.trim() ? result.role || session.role : null);
      setMessage(next.trim() ? null : 'Cerraste la sesión.');
    } finally {
      setBusy(false);
    }
  }

  if (active) {
    return (
      <div className="adm-section__head">
        <Status tone="success">Sesión activa: {ROLE_NAMES[active] || active}</Status>
        <Button variant="quiet" compact busy={busy} onClick={() => { setToken(''); void open(''); }}>Cerrar sesión</Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void open(token);
      }}
    >
      <Toolbar>
        <TextField
          label="Credencial del equipo"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          error={error}
        />
        <Button type="submit" busy={busy}>{busy ? 'Comprobando…' : 'Entrar'}</Button>
      </Toolbar>
      {message && <p role="status" className="pub-hint">{message}</p>}
    </form>
  );
}
