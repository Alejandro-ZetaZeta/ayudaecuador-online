import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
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
  { method: 'GET', path: '/api/v1/public/centers.geojson', group: 'publico', scope: 'Público · GIS', purpose: 'Capa GeoJSON RFC 7946 para QGIS, ArcGIS, COE y Google My Maps.' },
  { method: 'GET', path: '/api/v1/public/centers.lnd', group: 'mcp', scope: 'Público · LND', purpose: 'Feed LANDDY .lnd 1.1 verificable sin datos personales (solo Fase 1).' },
  { method: 'GET', path: '/api/v1/openapi.json', group: 'publico', scope: 'OpenAPI 3.1', purpose: 'Contrato completo legible por Postman, Swagger, n8n y clientes HTTP.' },
  { method: 'GET', path: '/api/v1/agent-playbook.json', group: 'mcp', scope: 'Agentes IA', purpose: 'Matriz de roles, permisos y compuertas humanas para agentes MCP.' },
  { method: 'GET', path: '/api/integrations/paquidermus/status', group: 'mcp', scope: 'MCP · Paquidermus', purpose: 'Estado de salud, vectores y total de bloques del namespace ayudaecuador.' },
  { method: 'POST', path: '/api/integrations/paquidermus/sync', group: 'mcp', scope: 'MCP · Admin', purpose: 'Publica el feed .lnd 1.1 de centros verificados hacia PUT /ingest/ayudaecuador.' },
  { method: 'POST', path: '/api/integrations/paquidermus/search', group: 'mcp', scope: 'MCP · Lectura', purpose: 'Consulta search, context o recall en Paquidermus con citas y hashes.' },
  { method: 'GET', path: '/api/integrations/redir/center-qr/:slug', group: 'integraciones', scope: 'Fase 1 · QR', purpose: 'Genera QR dinámico en redir.page y SVG imprimible (excluido de Fase 2).' },
  { method: 'POST', path: '/api/integrations/test-hmac', group: 'integraciones', scope: 'Webhooks', purpose: 'Simulador de firma HMAC-SHA256 para n8n, Make, Zapier o Slack.' },
  { method: 'POST', path: '/api/ai/citizen-match', group: 'operacion', scope: 'IA · Público', purpose: 'Recomienda centros verificados según los insumos que desea donar la persona.' },
  { method: 'POST', path: '/api/ai/extract-needs', group: 'operacion', scope: 'IA · Campo', purpose: 'Convierte mensajes de WhatsApp o notas de radio en ítems estructurados.' },
  { method: 'POST', path: '/api/ai/triage-entity', group: 'operacion', scope: 'IA · Auditoría', purpose: 'Analiza RUC/Cédula, coherencia geográfica y respaldo para revisión humana.' },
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
  const [fieldNote, setFieldNote] = useState(
    'Urgente en Portoviejo Norte: nos quedan 4 botellones de agua, necesitamos 80 botellones 20L, insulina rápida y 2 camionetas 4x4. Ropa de adulto ya cubierta por hoy.'
  );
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
    <div className="space-y-8">
      {/* Header + Honest Stack Clarification */}
      <div className="border-b border-slate-200 pb-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-emerald-700 mb-2">
              OpenAPI 3.1 · MCP Streamable HTTP · MITNC-1.0
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              API, MCP e integraciones
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
              Conecta sistemas del COE, automatizaciones en n8n, mapas GIS o agentes IA con los datos verificados de ayudaecuador.online.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="nb-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              OpenAPI JSON
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onJumpToReports}
              className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              Abrir constructor de informes
            </button>
          </div>
        </div>

        {/* Stack clarity (resolves PHP vs Node question cleanly) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-xl bg-white border border-slate-200">
            <p className="text-xs font-medium text-emerald-700">En ejecución ahora (Easypanel y vista previa)</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              Node.js 24 · Express · React 19 · MariaDB 11 · Redis 7
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Sirve el portal web, las rutas API, el módulo aislado de Fase 2 y la conexión directa con Paquidermus Index v0.5.1.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white border border-slate-200">
            <p className="text-xs font-medium text-slate-500">Alternativa open-source para hosting compartido</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              Paquete PHP 8.4 · Laravel 11 en <span className="font-mono text-xs">/cpanel_deploy</span>
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Exportación paralela opcional para despliegues en cPanel con Apache. No se ejecuta en esta instancia Node.js.
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {([
          { id: 'endpoints', label: 'Endpoints y OpenAPI' },
          { id: 'mcp', label: 'MCP y Agentes' },
          { id: 'connectors', label: 'Webhooks y Conectores' },
          { id: 'ai', label: 'Herramientas IA' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Endpoints */}
      {subTab === 'endpoints' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
                placeholder="Buscar endpoint, método o uso..."
                className="nb-input w-full pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'all', label: 'Todos' },
                { id: 'publico', label: 'Público' },
                { id: 'mcp', label: 'MCP / LND' },
                { id: 'operacion', label: 'IA y Validación' },
                { id: 'integraciones', label: 'QR / Webhooks' },
              ] as const).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setRouteGroup(g.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    routeGroup === g.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-panel overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Método</th>
                  <th className="py-3 px-4">Ruta</th>
                  <th className="py-3 px-4">Ámbito</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleEndpoints.map((ep) => (
                  <tr key={`${ep.method}:${ep.path}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {ep.method}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-emerald-800 whitespace-nowrap">
                      {ep.path}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{ep.scope}</td>
                    <td className="py-3 px-4 text-xs text-slate-700 leading-relaxed">{ep.purpose}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            ep.path,
                            `curl -X ${ep.method} "${window.location.origin}${ep.path}"`
                          )
                        }
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === ep.path ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === ep.path ? 'Copiado' : 'cURL'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: MCP & Agents */}
      {subTab === 'mcp' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 surface-panel p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Servidor Paquidermus Index</h2>
                <button
                  type="button"
                  onClick={handleCheckPqStatus}
                  disabled={pqLoading}
                  className="nb-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${pqLoading ? 'animate-spin' : ''}`} />
                  {pqLoading ? 'Consultando...' : 'Probar conexión'}
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Instancia self-hosted dedicada para indexar únicamente centros verificados de Fase 1 en formato <span className="font-mono">.lnd 1.1</span>. Nunca incluye datos personales ni registros de Fase 2.
              </p>
              <div className="text-xs space-y-1.5 border-t border-slate-100 pt-3">
                <p className="text-slate-600">
                  Endpoint MCP: <span className="font-mono text-slate-900">https://index.ayudaecuador.online/mcp/ayudaecuador</span>
                </p>
                <p className="text-slate-600">
                  Namespace: <span className="font-mono text-slate-900">ayudaecuador</span>
                </p>
              </div>
              {pqStatus && (
                <div className="text-xs rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <p className={`font-semibold ${pqStatus.connected ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {pqStatus.connected ? 'Conectado' : 'Sin conexión directa en este entorno'}
                  </p>
                  {pqStatus.connected ? (
                    <p className="text-slate-600 tabular-nums">
                      Versión {pqStatus.health?.version || 'v0.5.1'} · Vectores: {pqStatus.health?.vectors ? 'activos' : 'inactivos'} · Bloques:{' '}
                      {pqStatus.status?.namespaces?.[0]?.blocks ?? 0}
                    </p>
                  ) : (
                    <p className="text-slate-600">
                      {pqStatus.reason || 'Configura PAQUIDERMUS_BASE_URL y PAQUIDERMUS_READ_TOKEN en el entorno del servidor.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 rounded-xl bg-slate-900 text-slate-100 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">
                  Configuración para clientes MCP (Claude Desktop, Cursor, agentes)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('mcp-cfg', MCP_CONFIG_SNIPPET)}
                  className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'mcp-cfg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'mcp-cfg' ? 'Copiado' : 'Copiar JSON'}
                </button>
              </div>
              <pre className="font-mono text-xs leading-relaxed text-emerald-300 overflow-x-auto">
                {MCP_CONFIG_SNIPPET}
              </pre>
              <p className="text-[11px] text-slate-400">
                Usa siempre el token de solo lectura (scope read) para agentes externos. Reserva el token de administración para la sincronización del servidor.
              </p>
            </div>
          </div>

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
        </div>
      )}

      {/* Tab 3: Connectors & Webhooks */}
      {subTab === 'connectors' && (
        <IntegrationHubSection onInspectConnector={onInspectConnector} />
      )}

      {/* Tab 4: AI Field Tools */}
      {subTab === 'ai' && (
        <div className="surface-panel p-6 space-y-5 max-w-4xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Extractor de necesidades desde notas de campo
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Pega un mensaje breve de WhatsApp o radio y conviértelo en datos estructurados listos para cargar al centro.
              </p>
            </div>
          </div>

          <textarea
            value={fieldNote}
            onChange={(e) => setFieldNote(e.target.value)}
            rows={4}
            className="nb-input w-full p-3 text-sm leading-relaxed"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExtractNeeds}
              disabled={aiLoading}
              className="nb-btn nb-btn-primary px-4 py-2 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading ? 'Analizando...' : 'Analizar nota de campo'}
            </button>
            <span className="text-xs text-slate-500">
              Requiere <span className="font-mono">GEMINI_API_KEY</span> configurada en el servidor.
            </span>
          </div>

          {aiError && <p className="text-xs text-red-700">{aiError}</p>}
          {aiResult && (
            <pre className="p-4 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs overflow-x-auto leading-relaxed">
              {aiResult}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
