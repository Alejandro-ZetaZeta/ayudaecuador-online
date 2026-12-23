import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleCheck, Copy, TriangleAlert } from 'lucide-react';
import {
  Actions, Button, Check, Empty, Facts, Fields, List, More, Notice, OutLink,
  Page, Row, Section, SelectField, Skeleton, Status, TextAreaField, TextField,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

type PaquidermusRole = 'reader' | 'contributor' | 'verifier' | 'admin';

interface PaquidermusApp {
  id: string;
  name: string;
  organization: string;
  namespace: string;
  role: PaquidermusRole;
  scopes: string[];
  token_prefix: string;
  status: 'active' | 'revoked';
  created_by_role: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  request_count: number;
  notes: string;
}

interface A2ARules {
  version: string;
  protocol: string;
  mandatory_invariants: string[];
  accepted_categories: string[];
  blocked_categories: string[];
  authentication: { header: string; required_scope: string; manage_tokens_ui: string };
}

interface A2AReport {
  id: string;
  folio: string;
  app_name: string;
  category: string;
  title: string;
  province: string;
  city: string;
  needs_verification: boolean;
  authenticated_by_token: boolean;
  content_sha256: string;
  source_uri: string;
  status: string;
  received_at: string;
}

const ROLE_LABELS: Record<PaquidermusRole, string> = {
  reader: 'Solo leer',
  contributor: 'Leer y enviar reportes',
  verifier: 'Leer y revisar fuentes',
  admin: 'Administrar el espacio',
};

const SCOPE_LABELS: Record<string, string> = {
  'read:centers': 'Leer centros',
  'read:lnd': 'Leer informes .lnd',
  'read:timeline': 'Leer la cronología',
  'write:reports': 'Enviar reportes',
  'write:extract': 'Extraer texto',
  'a2a:research': 'Investigar con otros asistentes',
  'verify:sources': 'Revisar fuentes',
};

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-x-auto text-sm';

const ALL_SCOPES = [
  'read:centers',
  'read:lnd',
  'read:timeline',
  'write:reports',
  'write:extract',
  'a2a:research',
  'verify:sources',
];

export function PaquidermusAppManager({ actorRole, sessionRole }: { actorRole: string; sessionRole: string }) {
  const canManage = actorRole === 'super_admin' || actorRole === 'coordinator';
  // Solo se pide lo que la sesión puede leer.
  const canReadApps = ['super_admin', 'coordinator'].includes(sessionRole);
  const canReadReports = canReadApps || ['official_media', 'field_reporter'].includes(sessionRole);

  const [apps, setApps] = useState<PaquidermusApp[]>([]);
  const [mcpUrl, setMcpUrl] = useState('https://index.ayudaecuador.online/mcp/ayudaecuador');
  const [defaultScopes, setDefaultScopes] = useState<Record<PaquidermusRole, string[]>>({
    reader: ['read:centers', 'read:lnd', 'read:timeline'],
    contributor: ['read:centers', 'read:lnd', 'read:timeline', 'write:reports', 'write:extract', 'a2a:research'],
    verifier: ['read:centers', 'read:lnd', 'read:timeline', 'write:reports', 'verify:sources', 'a2a:research'],
    admin: ALL_SCOPES,
  });

  const [rules, setRules] = useState<A2ARules | null>(null);
  const [reports, setReports] = useState<A2AReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Registration form
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [namespace, setNamespace] = useState('ayudaecuador');
  const [role, setRole] = useState<PaquidermusRole>('contributor');
  const [scopes, setScopes] = useState<string[]>(defaultScopes.contributor);
  const [expiryDays, setExpiryDays] = useState(90);
  const [notes, setNotes] = useState('');
  const [revealedToken, setRevealedToken] = useState<{ appName: string; token: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // A2A test report
  const [testTitle, setTestTitle] = useState('');
  const [testSummary, setTestSummary] = useState('');
  const [testSourceUri, setTestSourceUri] = useState('');
  const [testProvince, setTestProvince] = useState('Manabí');
  const [testCity, setTestCity] = useState('');
  const [testCategory, setTestCategory] = useState('acopio');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [appsRes, rulesRes, repRes] = await Promise.all([
        canReadApps ? fetch('/api/v1/paquidermus/apps') : null,
        fetch('/api/v1/a2a/rules.json'),
        canReadReports ? fetch('/api/v1/a2a/reports') : null,
      ]);
      if (appsRes?.ok) {
        const d = await appsRes.json();
        setApps(d.apps || []);
        if (d.mcp_url) setMcpUrl(d.mcp_url);
        if (d.role_default_scopes) setDefaultScopes(d.role_default_scopes);
      }
      if (rulesRes.ok) setRules(await rulesRes.json());
      if (repRes?.ok) {
        const d = await repRes.json();
        setReports(d.reports || []);
      }
    } catch {
      setError('No se pudo cargar el estado de Paquidermus y A2A.');
    } finally {
      setLoading(false);
    }
  }, [canReadApps, canReadReports]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleRoleChange(next: PaquidermusRole) {
    setRole(next);
    setScopes(defaultScopes[next] || ALL_SCOPES);
  }

  function toggleScope(scope: string) {
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback('Copia manual requerida: el navegador bloqueó el portapapeles.');
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await fetch('/api/v1/paquidermus/apps', {
      method: 'POST',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        name,
        organization,
        namespace,
        role,
        scopes,
        expiry_days: expiryDays,
        notes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'No se pudo registrar la app.');
      return;
    }
    setRevealedToken({ appName: d.app.name, token: d.plaintext_token });
    setAdding(false);
    setName('');
    setOrganization('');
    setNotes('');
    setFeedback('Aplicación registrada. Copia su clave ahora.');
    await loadAll();
  }

  async function handleRotate(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/paquidermus/apps/${id}/rotate`, {
      method: 'POST',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'No se pudo rotar el token.');
      return;
    }
    setRevealedToken({ appName: d.app.name, token: d.plaintext_token });
    setFeedback('Clave nueva creada. La anterior ya no funciona.');
    await loadAll();
  }

  async function handleRevoke(id: string) {
    setError(null);
    const res = await fetch(`/api/v1/paquidermus/apps/${id}/revoke`, {
      method: 'POST',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'No se pudo revocar la app.');
      return;
    }
    setFeedback(`${d.app.name} ya no tiene acceso.`);
    await loadAll();
  }

  async function handleSubmitA2A(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (revealedToken?.token) {
      headers.Authorization = `Bearer ${revealedToken.token}`;
    }
    const res = await fetch('/api/v1/a2a/reports', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        category: testCategory,
        title: testTitle,
        summary: testSummary,
        province: testProvince,
        city: testCity,
        source_uri: testSourceUri,
        published_at_utc5: new Date().toISOString(),
        confidence: 'media',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'El envío A2A fue rechazado por las reglas de validación.');
      return;
    }
    setTestTitle('');
    setTestSummary('');
    setTestSourceUri('');
    setTestCity('');
    setFeedback(`Reporte ${d.report.folio} recibido. Queda por comprobar.`);
    await loadAll();
  }

  const mcpSnippet = revealedToken
    ? JSON.stringify(
        {
          mcpServers: {
            paquidermus: {
              url: mcpUrl,
              headers: { Authorization: `Bearer ${revealedToken.token}` },
            },
          },
        },
        null,
        2
      )
    : '';

  return (
    <Page>
      {error && <Notice tone="danger" icon={TriangleAlert} title={error} live="alert" />}
      {!error && feedback && <Notice tone="success" icon={CircleCheck} title={feedback} live="status" />}

      {revealedToken && (
        <Section
          title={`Clave de ${revealedToken.appName}`}
          hint="Cópiala ahora. No se vuelve a mostrar: aquí solo queda su huella."
          actions={<Button variant="quiet" onClick={() => setRevealedToken(null)}>Ya la guardé</Button>}
        >
          <pre className={PRE} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{revealedToken.token}</pre>
          <div>
            <Button icon={Copy} onClick={() => copyText('tok', revealedToken.token)}>{copiedId === 'tok' ? 'Copiada' : 'Copiar clave'}</Button>
          </div>
          <More summary="Configuración para conectar un asistente de IA (MCP)">
            <pre className={PRE}>{mcpSnippet}</pre>
            <div><Button variant="quiet" onClick={() => copyText('mcp', mcpSnippet)}>{copiedId === 'mcp' ? 'Copiado' : 'Copiar JSON'}</Button></div>
          </More>
        </Section>
      )}

      <Section
        title="Aplicaciones con acceso"
        hint="Cada programa o asistente que lee o envía datos usa su propia clave. Si una se pierde, la cambias sin afectar a las demás."
        actions={canManage && !adding && <Button onClick={() => setAdding(true)}>Registrar aplicación</Button>}
      >
        {!canManage && <p>Para crear, cambiar o quitar claves necesitas el rol de coordinación o administración.</p>}

        {adding && canManage && (
          <form onSubmit={handleRegister}>
            <Fields two>
              <TextField label="Nombre" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} />
              <TextField label="Organización (opcional)" value={organization} onChange={(e) => setOrganization(e.target.value)} />
              <SelectField label="Qué puede hacer" value={role} onChange={(e) => handleRoleChange(e.target.value as PaquidermusRole)}>
                {Object.entries(ROLE_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </SelectField>
              <TextField label="Días que dura la clave" type="number" min={7} max={365} value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))} />
              <div className="adm-wide">
                <More summary="Permisos exactos y notas">
                  <TextField label="Espacio (namespace)" value={namespace} onChange={(e) => setNamespace(e.target.value)} />
                  <fieldset>
                    <legend className="pub-label">Permisos</legend>
                    {ALL_SCOPES.map((s) => (
                      <Check key={s} checked={scopes.includes(s)} onChange={() => toggleScope(s)} label={<>{SCOPE_LABELS[s]} <code>{s}</code></>} />
                    ))}
                  </fieldset>
                  <TextField label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
                </More>
              </div>
              <div className="adm-wide">
                <Actions>
                  <Button type="submit">Registrar y crear clave</Button>
                  <Button variant="quiet" onClick={() => setAdding(false)}>Cancelar</Button>
                </Actions>
              </div>
            </Fields>
          </form>
        )}

        {loading && apps.length === 0 ? (
          <Skeleton />
        ) : apps.length === 0 ? (
          <Empty title="Aún no hay aplicaciones">Registra la primera para darle una clave propia.</Empty>
        ) : (
          <List label="Aplicaciones">
            {apps.map((app) => (
              <Row
                key={app.id}
                title={app.name}
                meta={`${app.organization}. ${ROLE_LABELS[app.role]}. ${app.status === 'active' ? `Vence el ${app.expires_at.slice(0, 10)}` : 'Ya no tiene acceso'}`}
                aside={<Status tone={app.status === 'active' ? 'success' : 'danger'}>{app.status === 'active' ? 'Activa' : 'Revocada'}</Status>}
              >
                <Facts
                  items={[
                    ['Último uso', app.last_used_at ? app.last_used_at.slice(0, 16).replace('T', ' ') : 'Sin uso'],
                    ['Peticiones', app.request_count],
                    ['Permisos', app.scopes.map((s) => SCOPE_LABELS[s] ?? s).join(', ')],
                    ['Espacio', app.namespace],
                    ['La clave empieza con', <code key="t">{app.token_prefix}</code>],
                    ['Notas', app.notes],
                  ]}
                />
                {canManage && app.status === 'active' && (
                  <Actions>
                    <Button variant="quiet" onClick={() => { if (window.confirm(`La clave actual de ${app.name} dejará de funcionar. ¿Crear una nueva?`)) void handleRotate(app.id); }}>Cambiar clave</Button>
                    <Button variant="quiet" onClick={() => { if (window.confirm(`${app.name} perderá el acceso. ¿Quitarlo?`)) void handleRevoke(app.id); }}>Quitar acceso</Button>
                  </Actions>
                )}
              </Row>
            ))}
          </List>
        )}
      </Section>

      <Section title="Reportes enviados por asistentes" hint="Llegan sin publicar. Una persona del equipo los comprueba antes.">
        {reports.length === 0 ? (
          <Empty title="Aún no ha llegado ninguno" />
        ) : (
          <List label="Reportes de asistentes">
            {reports.slice(0, 5).map((r) => (
              <Row
                key={r.id}
                title={r.title}
                meta={`${r.city}, ${r.province}. ${r.received_at.slice(0, 10)}`}
                aside={<Status tone={r.needs_verification ? 'warn' : 'neutral'}>{r.needs_verification ? 'Por comprobar' : r.status}</Status>}
              >
                <Facts
                  items={[
                    ['Folio', r.folio],
                    ['Enviado por', r.app_name],
                    ['Clave', r.authenticated_by_token ? 'Firmado con clave' : 'Sin clave'],
                    ['Huella (SHA-256)', <code key="h">{r.content_sha256.slice(0, 16)}</code>],
                  ]}
                />
                <div><OutLink href={r.source_uri}>Ver fuente</OutLink></div>
              </Row>
            ))}
          </List>
        )}
        {reports.length > 5 && <p className="pub-hint">Se muestran los 5 más recientes de {reports.length}.</p>}

        <More summary="Enviar un reporte de prueba">
          <form onSubmit={handleSubmitA2A}>
            <Fields two>
              <SelectField label="Tipo" value={testCategory} onChange={(e) => setTestCategory(e.target.value)}>
                <option value="acopio">Acopio</option>
                <option value="albergue">Albergue</option>
                <option value="necesidad">Necesidad</option>
                <option value="alerta">Alerta</option>
                <option value="via">Vía</option>
                <option value="organizacion">Organización</option>
              </SelectField>
              <TextField label="Título" required value={testTitle} onChange={(e) => setTestTitle(e.target.value)} />
              <TextField label="Provincia" value={testProvince} onChange={(e) => setTestProvince(e.target.value)} />
              <TextField label="Ciudad (opcional)" value={testCity} onChange={(e) => setTestCity(e.target.value)} />
              <div className="adm-wide">
                <TextAreaField label="Resumen" hint="Quitamos cuentas bancarias y cédulas." required rows={3} value={testSummary} onChange={(e) => setTestSummary(e.target.value)} />
              </div>
              <div className="adm-wide">
                <TextField label="Enlace de la fuente" hint="Empieza con https://" required type="url" value={testSourceUri} onChange={(e) => setTestSourceUri(e.target.value)} />
              </div>
              <div className="adm-wide"><Button variant="quiet" type="submit">Enviar a revisión</Button></div>
            </Fields>
          </form>
        </More>
        <More summary="Reglas para los asistentes (protocolo A2A)">
          <ul style={{ listStyle: 'disc', paddingLeft: '1.25rem', display: 'grid', gap: 'var(--pub-s2)' }}>
            {(rules?.mandatory_invariants || []).map((inv) => <li key={inv}>{inv}</li>)}
          </ul>
          <Actions>
            <OutLink href="/.well-known/agent.json">agent.json</OutLink>
            <OutLink href="/api/v1/a2a/rules.json">rules.json</OutLink>
          </Actions>
        </More>
      </Section>
    </Page>
  );
}
