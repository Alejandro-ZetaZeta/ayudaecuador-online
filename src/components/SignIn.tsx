import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { createAuthSessionGate } from '../lib/authSessionGate';
import { openCuratorSession, readCuratorSession, readCuratorToken, writeCuratorToken, type CuratorSession } from '../lib/curatorSession';
import { Button, More, Notice, TextField, Toolbar } from './ui/admin';

export const ROLE_NAMES: Record<string, string> = {
  super_admin: 'Administración',
  coordinator: 'Coordinación',
  official_media: 'Medio oficial',
  field_reporter: 'Reportero de campo',
  center_admin: 'Gestor de centro',
  public: 'Público',
};

const PROBLEMS: Record<string, [title: string, detail: string]> = {
  'sin-rol': ['Tu cuenta todavía no tiene permisos', 'Tu usuario funciona, pero nadie le ha asignado una función. Pídele a administración que te agregue al equipo.'],
  'no-disponible': ['No pudimos entrar', 'El inicio de sesión no respondió. Prueba otra vez en un momento.'],
  cancelado: ['No terminaste de entrar', 'Puedes intentarlo otra vez.'],
  vencido: ['Pasó mucho tiempo', 'Vuelve a pulsar «Entrar con mi cuenta».'],
};

/** Si el inicio de sesión falló, el servidor lo dice en la dirección. */
export function readLoginProblem(): string | null {
  const problem = new URLSearchParams(window.location.search).get('entrar');
  return problem && Object.hasOwn(PROBLEMS, problem) ? problem : null;
}

/** Va en un efecto: React puede repetir el primer render, y ahí el aviso ya se habría borrado. */
export function clearLoginProblem(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('entrar')) return;
  url.searchParams.delete('entrar');
  window.history.replaceState(window.history.state, '', url);
}

/** Entrar con cuenta propia; la credencial compartida queda como respaldo. */
export function SignIn({ problem, onSessionChange }: { problem?: string | null; onSessionChange?: (session: CuratorSession) => void }) {
  const [session, setSession] = useState<CuratorSession | null>(null);
  const [token, setToken] = useState(() => readCuratorToken());
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  // Entrar o salir invalida la consulta inicial que siga en camino.
  const gate = useRef(createAuthSessionGate());

  useEffect(() => {
    const generation = gate.current.begin();
    const abort = new AbortController();
    void readCuratorSession(abort.signal).then((current) => {
      if (!gate.current.isCurrent(generation)) return;
      setSession(current);
      onSessionChange?.(current);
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
        return;
      }
      if (result.logoutUrl) {
        window.location.assign(result.logoutUrl);
        return;
      }
      const current = await readCuratorSession();
      if (!gate.current.isCurrent(generation)) return;
      setSession(current);
      onSessionChange?.(current);
      setMessage(next.trim() ? null : 'Cerraste la sesión.');
    } finally {
      setBusy(false);
    }
  }

  if (!session) return <p role="status">Comprobando tu sesión…</p>;

  if (session.authenticated) {
    return (
      <div className="adm-section">
        <p><strong>{session.name ?? 'Entraste con una credencial del equipo'}</strong><br />{ROLE_NAMES[session.role] || session.role}</p>
        <div><Button variant="quiet" busy={busy} onClick={() => { setToken(''); void open(''); }}>Cerrar sesión</Button></div>
      </div>
    );
  }

  const credentialForm = (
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
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          error={error}
        />
        <Button type="submit" variant={session.sso ? 'quiet' : undefined} busy={busy}>{busy ? 'Comprobando…' : 'Entrar'}</Button>
      </Toolbar>
    </form>
  );

  return (
    <div className="adm-section">
      {problem && PROBLEMS[problem] && <Notice tone={problem === 'sin-rol' ? 'warn' : 'danger'} title={PROBLEMS[problem][0]} live="alert"><p>{PROBLEMS[problem][1]}</p></Notice>}
      <p>Es solo para el equipo. Para pedir ayuda, reportar o donar no hace falta una cuenta.</p>
      {session.sso ? (
        <>
          <div>
            <Button
              icon={LogIn}
              onClick={() => {
                // Una credencial guardada antes tendría prioridad sobre la cuenta
                writeCuratorToken('');
                window.location.assign(`/api/auth/login?volver=${encodeURIComponent(window.location.hash.slice(1) || 'panel')}`);
              }}
            >
              Entrar con mi cuenta
            </Button>
          </div>
          <p className="pub-hint">Escribes tu usuario y contraseña en la página segura del equipo y vuelves aquí.</p>
          <More summary="Tengo una credencial del equipo">{credentialForm}</More>
        </>
      ) : credentialForm}
      {message && <p role="status" className="pub-hint">{message}</p>}
    </div>
  );
}
