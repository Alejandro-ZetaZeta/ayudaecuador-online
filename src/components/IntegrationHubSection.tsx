import { useState } from 'react';
import { Check, Copy, ExternalLink, Webhook } from 'lucide-react';
import {
  INTEGRATION_CONNECTORS,
  type IntegrationConnectorSpec,
} from '../data/tacticalCatalog';
import TacticalTooltip from './TacticalTooltip';

interface HmacTestResponse {
  headers: Record<string, string>;
  payload: Record<string, unknown>;
}

interface LndExportResponse {
  mime_type: string;
  citation_ref: string;
  lnd_document: string;
}

interface IntegrationHubSectionProps {
  onInspectConnector: (connector: IntegrationConnectorSpec) => void;
}

const CATEGORY_TABS: { id: 'all' | IntegrationConnectorSpec['category']; label: string }[] = [
  { id: 'all', label: 'Todos (8)' },
  { id: 'messaging_ai', label: 'WhatsApp / Radio IA' },
  { id: 'social_rss', label: 'Redes & RSS' },
  { id: 'erp_sheets', label: 'ERP / Sheets / n8n' },
  { id: 'mcp_protocol', label: 'MCP & .lnd' },
  { id: 'gis_maps', label: 'GIS / GeoJSON' },
  { id: 'official_alerts', label: 'Extensión CAP-XML' },
];

export default function IntegrationHubSection({ onInspectConnector }: IntegrationHubSectionProps) {
  const [catFilter, setCatFilter] = useState<'all' | IntegrationConnectorSpec['category']>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live HMAC Webhook Simulator
  const [webhookEvent, setWebhookEvent] = useState('need.critical_created');
  const [webhookSlug, setWebhookSlug] = useState('coliseo-portoviejo-norte');
  const [hmacLoading, setHmacLoading] = useState(false);
  const [hmacResult, setHmacResult] = useState<HmacTestResponse | null>(null);

  // Live LANDDY (.lnd) Exporter for Paquidermus MCP
  const [lndSlug, setLndSlug] = useState('coliseo-portoviejo-norte');
  const [lndProvince, setLndProvince] = useState('Manabí');
  const [lndLoading, setLndLoading] = useState(false);
  const [lndResult, setLndResult] = useState<LndExportResponse | null>(null);

  const visibleConnectors =
    catFilter === 'all'
      ? INTEGRATION_CONNECTORS
      : INTEGRATION_CONNECTORS.filter((c) => c.category === catFilter);

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleGenerateHmac = async () => {
    setHmacLoading(true);
    try {
      const res = await fetch('/api/integrations/test-hmac', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: webhookEvent, centerSlug: webhookSlug }),
      });
      const data = await res.json();
      if (res.ok) setHmacResult(data);
    } finally {
      setHmacLoading(false);
    }
  };

  const handleExportLnd = async () => {
    setLndLoading(true);
    try {
      const res = await fetch('/api/integrations/export-lnd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ centerSlug: lndSlug, province: lndProvince, operationalStatus: 'activo' }),
      });
      const data = await res.json();
      if (res.ok) setLndResult(data);
    } finally {
      setLndLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Connectors & Platform Ingestion Hub */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Webhook className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>Documentación viva de conectores · /docs/INTEGRACIONES_Y_CONECTORES.md</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-950 mt-0.5 flex items-center gap-2">
              <span>Hub de Integración, Extensiones e Ingesta de Plataformas</span>
              <TacticalTooltip
                label="Detalles de seguridad para integraciones"
                title="5 Barreras para Todo Conector Nuevo"
                summary="Cada adaptador pasa por UrlGuard anti-SSRF, redacción de PII bajo LOPDP, compuerta humana para estado verified, invalidación APCu/Redis y locks de cron."
                specCode="UrlGuard + LIBXML_NONET + HMAC-SHA256"
              />
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <span>OpenAPI 3.1</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href="/api/v1/agent-playbook.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <span>Agent Playbook</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-1">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCatFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                catFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {visibleConnectors.map((conn) => (
            <div
              key={conn.id}
              className="p-5 border-b border-slate-200 flex flex-col justify-between gap-3 hover:bg-slate-50/70 transition-colors text-xs"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-slate-500">
                  <span className="font-mono">{conn.direction} · {conn.protocol}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-950">{conn.name}</h3>
                <p className="text-slate-600 leading-relaxed">{conn.summary}</p>
                <div className="font-mono text-[11px] text-slate-800 pt-1">
                  {conn.endpoint}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500 truncate">{conn.authMode}</span>
                <button
                  type="button"
                  onClick={() => onInspectConnector(conn)}
                  className="px-3 py-1.5 rounded-md bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  Ver Contrato y Probar
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Webhook HMAC Simulator & LANDDY (.lnd) Exporter */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-950">
              Simulador de Webhook Firmado (HMAC-SHA256)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Genera cabecera <code className="font-mono">X-AyudaEC-Signature</code> verificable en n8n, Zapier o Slack.
            </p>
          </div>
          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="wh-event" className="block font-medium text-slate-700 mb-1">Evento</label>
                <select
                  id="wh-event"
                  value={webhookEvent}
                  onChange={(e) => setWebhookEvent(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                >
                  <option value="need.critical_created">need.critical_created</option>
                  <option value="center.verified">center.verified</option>
                  <option value="center.status_changed">center.status_changed</option>
                  <option value="official_bulletin.published">official_bulletin.published</option>
                </select>
              </div>
              <div>
                <label htmlFor="wh-slug" className="block font-medium text-slate-700 mb-1">Slug del centro</label>
                <input
                  id="wh-slug"
                  value={webhookSlug}
                  onChange={(e) => setWebhookSlug(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleGenerateHmac}
              disabled={hmacLoading}
              className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {hmacLoading ? 'Firmando...' : 'Generar Firma HMAC-SHA256'}
            </button>

            {hmacResult && (
              <pre className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                {JSON.stringify(hmacResult, null, 2)}
              </pre>
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-950">
              Exportador LANDDY (.lnd) para Paquidermus MCP
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Serializa bloques verificables con hash <code className="font-mono">h:HASH</code> sin exponer PII.
            </p>
          </div>
          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="lnd-slug" className="block font-medium text-slate-700 mb-1">Bloque ::center</label>
                <input
                  id="lnd-slug"
                  value={lndSlug}
                  onChange={(e) => setLndSlug(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="lnd-prov" className="block font-medium text-slate-700 mb-1">Provincia</label>
                <input
                  id="lnd-prov"
                  value={lndProvince}
                  onChange={(e) => setLndProvince(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportLnd}
              disabled={lndLoading}
              className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {lndLoading ? 'Generando .lnd...' : 'Generar Bloque .lnd'}
            </button>

            {lndResult && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-slate-700">{lndResult.citation_ref}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('lnd', lndResult.lnd_document)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-medium cursor-pointer"
                  >
                    {copiedKey === 'lnd' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'lnd' ? 'Copiado' : 'Copiar .lnd'}</span>
                  </button>
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                  {lndResult.lnd_document}
                </pre>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
