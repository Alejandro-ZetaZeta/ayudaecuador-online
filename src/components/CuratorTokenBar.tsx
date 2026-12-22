import { useEffect, useState, type FormEvent } from 'react';
import { openCuratorSession, readCuratorSession, readCuratorToken } from '../lib/curatorSession';
import { Button, Status, TextField, Toolbar } from './ui/admin';

export const ROLE_NAMES: Record<string, string> = {
  super_admin: 'Administración',
  coordinator: 'Coordinación',
  official_media: 'Medio oficial',
  field_reporter: 'Reportero de campo',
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

  useEffect(() => {
    void readCuratorSession().then((session) => {
      onSessionChange?.(session);
      if (session.authenticated) setActive(session.role);
    });
  }, [onSessionChange]);

  async function open(next: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setMessage(null);
    try {
      const result = await openCuratorSession(next);
      if (!result.ok) {
        setError(result.error || 'No pudimos comprobar la credencial.');
        setActive(null);
        onSessionChange?.({ authenticated: false, role: 'public' });
        return;
      }
      const session = await readCuratorSession();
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
