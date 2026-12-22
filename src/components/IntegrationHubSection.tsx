import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  INTEGRATION_CONNECTORS,
  type IntegrationConnectorSpec,
} from '../data/tacticalCatalog';
import {
  Button, CopyButton, Facts, Fields, List, More, Notice, Row, Section, SelectField, TextField,
} from './ui/admin';

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const DIRECTION: Record<IntegrationConnectorSpec['direction'], string> = {
  'Ingesta (Entrada)': 'Recibe datos',
  'Salida (Push / Pull)': 'Envía datos',
  Bidireccional: 'Recibe y envía',
};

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
  { id: 'all', label: 'Todos' },
  { id: 'messaging_ai', label: 'WhatsApp y radio' },
  { id: 'social_rss', label: 'Redes y noticias' },
  { id: 'erp_sheets', label: 'Hojas de cálculo y n8n' },
  { id: 'mcp_protocol', label: 'Agentes (MCP y .lnd)' },
  { id: 'gis_maps', label: 'Mapas' },
  { id: 'official_alerts', label: 'Alertas oficiales' },
];

export default function IntegrationHubSection({ onInspectConnector }: IntegrationHubSectionProps) {
  const [catFilter, setCatFilter] = useState<'all' | IntegrationConnectorSpec['category']>('all');
  const [failed, setFailed] = useState(false);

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

  const handleGenerateHmac = async () => {
    setHmacLoading(true);
    setFailed(false);
    try {
      const res = await fetch('/api/integrations/test-hmac', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: webhookEvent, centerSlug: webhookSlug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error();
      setHmacResult(data);
    } catch {
      setFailed(true);
    } finally {
      setHmacLoading(false);
    }
  };

  const handleExportLnd = async () => {
    setLndLoading(true);
    setFailed(false);
    try {
      const res = await fetch('/api/integrations/export-lnd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ centerSlug: lndSlug, province: lndProvince, operationalStatus: 'activo' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error();
      setLndResult(data);
    } catch {
      setFailed(true);
    } finally {
      setLndLoading(false);
    }
  };

  return (
    <>
      <Section title="Conectores" hint="Formas ya preparadas de traer o enviar datos.">
        <Fields two>
          <SelectField label="Tipo" value={catFilter} onChange={(e) => setCatFilter(e.target.value as typeof catFilter)}>
            {CATEGORY_TABS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </SelectField>
        </Fields>
        <List label="Conectores">
          {visibleConnectors.map((conn) => (
            <Row
              key={conn.id}
              title={conn.name}
              meta={conn.summary}
              aside={DIRECTION[conn.direction]}
              actions={<Button variant="quiet" compact onClick={() => onInspectConnector(conn)}>Ver detalles y probar</Button>}
            />
          ))}
        </List>
      </Section>

      <Section title="Probar">
        <More summary="Aviso firmado para otro sistema (webhook)">
          <p>Crea un aviso de ejemplo con la firma <code>X-AyudaEC-Signature</code> (HMAC-SHA256), para comprobarla en n8n, Zapier o Slack.</p>
          <Fields two>
            <SelectField label="Qué pasó" value={webhookEvent} onChange={(e) => setWebhookEvent(e.target.value)}>
              <option value="need.critical_created">Nueva necesidad crítica</option>
              <option value="center.verified">Centro verificado</option>
              <option value="center.status_changed">Un centro cambió de estado</option>
              <option value="official_bulletin.published">Boletín oficial publicado</option>
            </SelectField>
            <TextField label="Código del centro" value={webhookSlug} onChange={(e) => setWebhookSlug(e.target.value)} />
            <div className="adm-wide"><Button variant="quiet" busy={hmacLoading} onClick={() => !hmacLoading && void handleGenerateHmac()}>{hmacLoading ? 'Firmando' : 'Crear aviso firmado'}</Button></div>
          </Fields>
          {hmacResult && <pre className={PRE} role="status">{JSON.stringify(hmacResult, null, 2)}</pre>}
        </More>
        <More summary="Ficha .lnd de un centro">
          <p>Crea el texto verificable que lee el índice Paquidermus, sin datos personales.</p>
          <Fields two>
            <TextField label="Código del centro" value={lndSlug} onChange={(e) => setLndSlug(e.target.value)} />
            <TextField label="Provincia" value={lndProvince} onChange={(e) => setLndProvince(e.target.value)} />
            <div className="adm-wide"><Button variant="quiet" busy={lndLoading} onClick={() => !lndLoading && void handleExportLnd()}>{lndLoading ? 'Creando' : 'Crear ficha'}</Button></div>
          </Fields>
          {lndResult && (
            <div className="adm-fields" role="status">
              <pre className={PRE}>{lndResult.lnd_document}</pre>
              <Facts items={[['Referencia', <code key="r" style={{ overflowWrap: 'anywhere' }}>{lndResult.citation_ref}</code>]]} />
              <div><CopyButton value={lndResult.lnd_document}>Copiar ficha</CopyButton></div>
            </div>
          )}
        </More>
        {failed && <Notice tone="warn" icon={TriangleAlert} title="El servidor no respondió. Inténtalo otra vez." live="alert" />}
      </Section>
    </>
  );
}
