import { useState } from 'react';
import { CircleCheck, Copy, TriangleAlert } from 'lucide-react';
import {
  Actions, Button, ButtonLink, CopyButton, DataTable, Empty, Facts, Fields, More, Notice, Page, Section, SelectField, Tabs, TextAreaField, TextField, Toolbar,
} from './ui/admin';
import AgenticRolePlaybook from './AgenticRolePlaybook';
import IntegrationHubSection from './IntegrationHubSection';
import type {
  IntegrationConnectorSpec,
  TacticalRoleId,
} from '../data/tacticalCatalog';

export type ApiSubTab = 'endpoints' | 'mcp' | 'connectors' | 'ai';

interface ApiMcpHubProps {
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onInspectConnector: (connector: IntegrationConnectorSpec) => void;
  onJumpToReports: () => void;
  onJumpToHelp: () => void;
  initialTab?: ApiSubTab;
}

interface EndpointSpec {
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  group: 'publico' | 'mcp' | 'operacion' | 'integraciones';
  scope: string;
  purpose: string;
}

const API_ENDPOINTS: EndpointSpec[] = [
  { method: 'GET', path: '/api/public/centers', group: 'publico', scope: 'Público', purpose: 'Listado de centros verificados filtrable por provincia, categoría y urgencia.' },
  { method: 'GET', path: '/api/public/centers/help', group: 'publico', scope: 'Público', purpose: 'Lugares vigentes donde la gente puede recibir agua, comida, salud o techo.' },
  { method: 'GET', path: '/api/v1/public/centers.geojson', group: 'publico', scope: 'Público · GIS', purpose: 'Capa GeoJSON RFC 7946 para QGIS, ArcGIS, COE y Google My Maps.' },
  { method: 'GET', path: '/api/v1/public/centers.lnd', group: 'mcp', scope: 'Público · LND', purpose: 'Feed LANDDY .lnd 1.1 verificable sin datos personales (solo Fase 1).' },
  { method: 'GET', path: '/api/v1/openapi.json', group: 'publico', scope: 'OpenAPI 3.1', purpose: 'Contrato completo legible por Postman, Swagger, n8n y clientes HTTP.' },
  { method: 'GET', path: '/api/v1/agent-playbook.json', group: 'mcp', scope: 'Agentes IA', purpose: 'Matriz de roles, permisos y compuertas humanas para agentes MCP.' },
  { method: 'GET', path: '/api/integrations/paquidermus/status', group: 'mcp', scope: 'MCP · Paquidermus', purpose: 'Estado de salud, vectores y total de bloques del namespace ayudaecuador.' },
  { method: 'POST', path: '/api/integrations/paquidermus/sync', group: 'mcp', scope: 'MCP · Admin', purpose: 'Publica el feed .lnd 1.1 de centros verificados hacia PUT /ingest/ayudaecuador.' },
  { method: 'POST', path: '/api/integrations/paquidermus/search', group: 'mcp', scope: 'MCP · Lectura', purpose: 'Consulta search, context o recall en Paquidermus con citas y hashes.' },
  { method: 'GET', path: '/api/integrations/redir/center-qr/:slug', group: 'integraciones', scope: 'Fase 1 · QR', purpose: 'Genera QR dinámico en redir.page y SVG imprimible (excluido de Fase 2).' },
  { method: 'POST', path: '/api/integrations/test-hmac', group: 'integraciones', scope: 'Webhooks', purpose: 'Simulador de firma HMAC-SHA256 para n8n, Make, Zapier o Slack.' },
  { method: 'POST', path: '/api/ai/citizen-match', group: 'operacion', scope: 'IA · Equipo', purpose: 'Recomienda centros verificados según los insumos que desea donar la persona.' },
  { method: 'POST', path: '/api/ai/extract-needs', group: 'operacion', scope: 'IA · Campo', purpose: 'Convierte mensajes de WhatsApp o notas de radio en ítems estructurados.' },
  { method: 'POST', path: '/api/ai/triage-entity', group: 'operacion', scope: 'IA · Auditoría', purpose: 'Analiza coherencia geográfica y respaldo para revisión humana.' },
  { method: 'POST', path: '/api/ai/classify-report', group: 'operacion', scope: 'IA · Reportes', purpose: 'Clasifica reportes ciudadanos o enlaces RSS por capa territorial.' },
  { method: 'POST', path: '/api/public/validate-ecuador-id', group: 'operacion', scope: 'Validación', purpose: 'Verifica dígito verificador Módulo 10/11 y consulta SRI MCP si está activo.' },
  { method: 'POST', path: '/api/public/lopdp/arco-requests', group: 'publico', scope: 'LOPDP · ARCO+', purpose: 'Registra solicitudes de acceso, rectificación, eliminación o revocatoria.' },
  { method: 'GET', path: '/api/v1/public/centers.csv', group: 'publico', scope: 'Público · CSV', purpose: 'Feed plano RFC 4180 (seguro ante fórmulas) para Excel y QGIS.' },
  { method: 'GET', path: '/api/v1/public/activities.csv', group: 'publico', scope: 'Autoría · CSV', purpose: 'Bitácora pública con hashes encadenados sin PII privada.' },
  { method: 'GET', path: '/api/v1/public/alerts.json', group: 'publico', scope: 'JSON Feed 1.1', purpose: 'Alertas y urgencias compatibles con Vigilant, ntfy.sh, Gotify y FreshRSS.' },
  { method: 'GET', path: '/api/v1/public/feeds-manifest.json', group: 'publico', scope: 'Diff · SHA-256', purpose: 'Manifiesto de hashes para detectar cambios sin descargar todo.' },
  { method: 'GET', path: '/api/v1/search/semantic', group: 'mcp', scope: 'Ontología local', purpose: 'Buscador en memoria con sinónimos humanitarios de Ecuador (sin daemon externo).' },
  { method: 'POST', path: '/api/v1/extract/clean', group: 'operacion', scope: 'Extractor TS', purpose: 'Extrae texto limpio/HTML y redacta PII generando huella SHA-256 y bloque .lnd.' },
  { method: 'GET', path: '/api/v1/volunteers/chain/verify', group: 'operacion', scope: 'Autoría · Cadena', purpose: 'Audita integridad de la cadena SHA-256 + HMAC de actividades.' },
  { method: 'GET', path: '/api/v1/volunteers/worker-tasks', group: 'mcp', scope: 'PC / Móvil', purpose: 'Cola real de tareas de verificación para equipos voluntarios (revisión humana).' },
  { method: 'GET', path: '/api/v2/reunification/cases', group: 'publico', scope: 'Fase 2 aislada', purpose: 'Casos públicos de personas y mascotas sin contactos privados ni rastreadores.' },
];

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "ayudaecuador-index": {
      "url": "https://index.ayudaecuador.online/mcp/ayudaecuador",
      "headers": {
        "Authorization": "Bearer <PAQUIDERMUS_READ_TOKEN>",
        "Accept": "application/json, text/event-stream"
      }
    }
  }
}`;

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const EXAMPLE_NOTE =
  'Urgente en Portoviejo Norte: nos quedan 4 botellones de agua, necesitamos 80 botellones 20L, insulina rápida y 2 camionetas 4x4. Ropa de adulto ya cubierta por hoy.';

interface PqStatusResponse {
  connected: boolean;
  namespace?: string;
  base_url?: string;
  health?: { status?: string; vectors?: boolean; version?: string } | null;
  status?: { namespaces?: Array<{ name: string; blocks: number }>; embed_workers?: number } | null;
  reason?: string;
}

export default function ApiMcpHub({
  activeRole,
  onSelectRole,
  onInspectConnector,
  onJumpToReports,
  onJumpToHelp,
  initialTab = 'endpoints',
}: ApiMcpHubProps) {
  const [subTab, setSubTab] = useState<ApiSubTab>(initialTab);
  const [routeSearch, setRouteSearch] = useState('');
  const [routeGroup, setRouteGroup] = useState<'all' | EndpointSpec['group']>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live Paquidermus status
  const [pqStatus, setPqStatus] = useState<PqStatusResponse | null>(null);
  const [pqLoading, setPqLoading] = useState(false);

  // AI tools state
  const [fieldNote, setFieldNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<string | null>(null);

  const visibleEndpoints = API_ENDPOINTS.filter((ep) => {
    if (routeGroup !== 'all' && ep.group !== routeGroup) return false;
    const q = routeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ep.path.toLowerCase().includes(q) ||
      ep.purpose.toLowerCase().includes(q) ||
      ep.scope.toLowerCase().includes(q)
    );
  });

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleCheckPqStatus = async () => {
    setPqLoading(true);
    try {
      const res = await fetch('/api/integrations/paquidermus/status');
      const data = (await res.json()) as PqStatusResponse;
      setPqStatus(data);
    } catch {
      setPqStatus({ connected: false, reason: 'No se pudo consultar el servidor MCP.' });
    } finally {
      setPqLoading(false);
    }
  };

  const handleExtractNeeds = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    try {
      const res = await fetch('/api/ai/extract-needs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: fieldNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo analizar la nota de campo.');
      setAiResult(JSON.stringify(json.result, null, 2));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error llamando al extractor IA.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <Page>
      <Tabs
        label="Secciones de API"
        value={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'endpoints', label: 'Direcciones' },
          { id: 'mcp', label: 'Agentes de IA' },
          { id: 'connectors', label: 'Conectores' },
          { id: 'ai', label: 'Leer una nota' },
        ]}
      />

      {subTab === 'endpoints' && (
        <Section
          title="Direcciones de la API"
          hint="Las públicas no piden clave."
          actions={
            <>
              <ButtonLink variant="quiet" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">Contrato OpenAPI</ButtonLink>
              <Button variant="quiet" onClick={onJumpToReports}>Crear un informe</Button>
            </>
          }
        >
          <Toolbar>
            <TextField label="Buscar" type="search" value={routeSearch} onChange={(e) => setRouteSearch(e.target.value)} />
            <SelectField label="Tipo" value={routeGroup} onChange={(e) => setRouteGroup(e.target.value as typeof routeGroup)}>
              <option value="all">Todas</option>
              <option value="publico">Datos públicos</option>
              <option value="mcp">Agentes y .lnd</option>
              <option value="operacion">IA y validación</option>
              <option value="integraciones">QR y webhooks</option>
            </SelectField>
          </Toolbar>
          {visibleEndpoints.length === 0 ? <Empty title="Ninguna dirección coincide" /> : (
            <DataTable
              label="Direcciones de la API"
              rows={visibleEndpoints}
              rowKey={(ep) => `${ep.method}:${ep.path}`}
              columns={[
                { head: 'Dirección', cell: (ep) => <code style={{ overflowWrap: 'anywhere' }}>{ep.method} {ep.path}</code> },
                { head: 'Para qué', cell: (ep) => ep.purpose },
                { head: 'Uso', cell: (ep) => ep.scope.replace(' · ', ', ') },
                { head: 'cURL', cell: (ep) => <CopyButton value={`curl -X ${ep.method} "${window.location.origin}${ep.path}"`}>Copiar</CopyButton> },
              ]}
            />
          )}
          <More summary="Con qué está hecho el servidor">
            <Facts
              items={[
                ['En uso', 'Node.js 22, Express y React 19. Los datos se guardan en archivos.'],
                ['Alternativa', <>PHP 8.4 y Laravel 11 para hosting compartido, en <code>/cpanel_deploy</code>. No corre en este servidor.</>],
              ]}
            />
          </More>
        </Section>
      )}

      {subTab === 'mcp' && (
        <>
          <Section title="Conectar un agente (MCP)" hint="MCP deja que Claude, Cursor u otro agente consulte los centros verificados. Nunca incluye personas ni mascotas.">
            <pre className={PRE}>{MCP_CONFIG_SNIPPET}</pre>
            <p>Usa siempre una clave de solo lectura.</p>
            <Actions>
              <Button icon={Copy} onClick={() => handleCopy('mcp-cfg', MCP_CONFIG_SNIPPET)}><span aria-live="polite">{copiedKey === 'mcp-cfg' ? 'Copiado' : 'Copiar configuración'}</span></Button>
              <Button variant="quiet" busy={pqLoading} onClick={() => !pqLoading && void handleCheckPqStatus()}>{pqLoading ? 'Probando' : 'Probar conexión'}</Button>
            </Actions>
            {pqStatus && (
              <Notice tone={pqStatus.connected ? 'success' : 'warn'} icon={pqStatus.connected ? CircleCheck : TriangleAlert} title={pqStatus.connected ? 'Conectado' : 'Este servidor no está conectado al índice'} live="status">
                <p>
                  {pqStatus.connected
                    ? `${pqStatus.status?.namespaces?.[0]?.blocks ?? 0} registros. Versión ${pqStatus.health?.version || 'sin dato'}. Búsqueda por significado ${pqStatus.health?.vectors ? 'activa' : 'inactiva'}.`
                    : pqStatus.reason || 'Define PAQUIDERMUS_BASE_URL y PAQUIDERMUS_READ_TOKEN en el servidor.'}
                </p>
              </Notice>
            )}
          </Section>
          <AgenticRolePlaybook
            activeRole={activeRole}
            onSelectRole={onSelectRole}
            onJumpToSection={(section) => {
              if (section === 'sitedeck') onJumpToHelp();
              else if (section === 'integrations') setSubTab('connectors');
              else if (section === 'ai') setSubTab('ai');
              else if (section === 'routes') setSubTab('endpoints');
              else setSubTab('mcp');
            }}
          />
        </>
      )}

      {subTab === 'connectors' && <IntegrationHubSection onInspectConnector={onInspectConnector} />}

      {subTab === 'ai' && (
        <Section title="Convertir una nota en una lista" hint="Pega un mensaje de WhatsApp o radio y la IA saca lo que se necesita. Revisa el resultado antes de usarlo.">
          <Fields>
            <TextAreaField label="Mensaje" hint="Quita nombres y teléfonos: el texto se envía a Google Gemini." rows={5} value={fieldNote} onChange={(e) => setFieldNote(e.target.value)} />
            <Actions>
              <Button busy={aiLoading || !fieldNote.trim()} onClick={() => !aiLoading && fieldNote.trim() && void handleExtractNeeds()}>{aiLoading ? 'Leyendo' : 'Sacar la lista'}</Button>
              {!fieldNote && <Button variant="quiet" onClick={() => setFieldNote(EXAMPLE_NOTE)}>Usar un ejemplo</Button>}
            </Actions>
          </Fields>
          {aiError && <Notice tone="warn" icon={TriangleAlert} title="No se pudo leer la nota" live="alert"><p>{aiError}</p></Notice>}
          {aiResult && <pre className={PRE} role="status">{aiResult}</pre>}
        </Section>
      )}
    </Page>
  );
}
