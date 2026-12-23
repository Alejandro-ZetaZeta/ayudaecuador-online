import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  ECUADOR_PROVINCES,
  EMERGENCY_CATEGORIES,
  EMERGENCY_CATEGORY_LABELS,
  FACT_CHECK_VERDICT_LABELS,
  type EmergencyTypeId,
  type IntelligenceFeedEntry,
} from '../types/sitedeck';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import {
  Actions, Button, CopyButton, Empty, Facts, Fields, List, LoadError, More, Notice, OutLink, Page, Row, Section, SelectField, Skeleton, Status,
  TextField, Toolbar, type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface TacticalNewsPanelProps {
  activeRole?: TacticalRoleId;
  onDonateForEmergency: (province: string, emergencyType: EmergencyTypeId) => void;
  onOpenReports: () => void;
  onOpenVerification?: () => void;
}

interface SourceCheck {
  id: string;
  name: string;
  url: string;
  source_group?: 'publico' | 'privado' | 'verificacion';
  status: 'live_rss' | 'unavailable';
  items_count: number;
  builtin: boolean;
}

interface FeedResponse {
  updated_at: string;
  live_rss_count: number;
  validated_emergencies_count: number;
  fact_checks_count: number;
  source_checks: SourceCheck[];
  outbound_rss?: Array<{ id: string; label: string; url: string }>;
  lnd_summary: {
    feed_url: string;
    verified_centers: number;
    critical_needs: number;
    emergency_types_tracked: number;
  };
  entries: IntelligenceFeedEntry[];
}

const DEFAULT_OUTBOUND_RSS = [
  { id: 'all', label: 'Todo el flujo', url: '/api/v1/feeds/all.rss' },
  { id: 'emergencies', label: 'Emergencias validadas', url: '/api/v1/feeds/emergencies.rss' },
  { id: 'factcheck', label: 'Verificaciones', url: '/api/v1/feeds/factcheck.rss' },
  { id: 'needs', label: 'Necesidades críticas', url: '/api/v1/feeds/needs.rss' },
];

const SOURCE_GROUP_LABELS: Record<'publico' | 'privado' | 'verificacion', string> = {
  publico: 'Fuente oficial',
  privado: 'Medio privado',
  verificacion: 'Verificación',
};

const VERDICT_TONE: Partial<Record<NonNullable<IntelligenceFeedEntry['verdict']>, Tone>> = { verificado_real: 'success', falso_manipulado: 'danger' };
const ALERT_TONE: Record<string, Tone> = { roja: 'danger', naranja: 'warn' };

/** Los RSS traen "Mon, 21 Dec 2026 22:24:46 +0000" y los registros propios "2026-12-22" (sin hora). */
function when(raw: string): string {
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const d = new Date(dayOnly ? `${raw}T12:00:00-05:00` : raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('es-EC', { dateStyle: 'medium', ...(dayOnly ? {} : { timeStyle: 'short' as const }), timeZone: 'America/Guayaquil' });
}

const KIND_ORDER: Record<IntelligenceFeedEntry['source_kind'], number> = { emergencia_validada: 0, verificacion_periodistica: 1, lnd_verificado: 1, rss_oficial: 2 };

function entryStatus(entry: IntelligenceFeedEntry): { label: string; tone: Tone } {
  if (entry.source_kind === 'verificacion_periodistica' && entry.verdict) {
    return { label: FACT_CHECK_VERDICT_LABELS[entry.verdict], tone: VERDICT_TONE[entry.verdict] ?? 'warn' };
  }
  if (entry.source_kind === 'emergencia_validada') {
    return { label: `Alerta ${entry.alert_level}`, tone: ALERT_TONE[entry.alert_level ?? ''] ?? 'info' };
  }
  if (entry.source_status === 'live_rss') return { label: SOURCE_GROUP_LABELS[entry.source_group ?? 'publico'], tone: 'neutral' };
  return { label: 'Fuente registrada', tone: 'neutral' };
}

export default function TacticalNewsPanel({
  activeRole = 'public',
  onDonateForEmergency,
  onOpenReports,
  onOpenVerification,
}: TacticalNewsPanelProps) {
  const [data, setData] = useState<FeedResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<string>('');
  const [sourceGroupFilter, setSourceGroupFilter] = useState<string>('');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [limit, setLimit] = useState(12);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newProvince, setNewProvince] = useState('Ecuador');
  const [newType, setNewType] = useState<EmergencyTypeId>('otra');
  const [sourceMsg, setSourceMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [savingSource, setSavingSource] = useState(false);

  const canManageSources = activeRole === 'official_media' || activeRole === 'super_admin';

  const loadFeeds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/intelligence/feeds');
      const json = await res.json();
      if (!res.ok) throw new Error('No se pudo consultar el panel de feeds.');
      setData(json as FeedResponse);
    } catch {
      setError('No se pudo actualizar el monitoreo de fuentes RSS en este momento.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeeds();
  }, [loadFeeds]);

  const provinces = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.entries.map((e) => e.province))).sort();
  }, [data]);

  const filteredEntries = useMemo(() => {
    if (!data) return [];
    return data.entries.filter((entry) => {
      if (kindFilter && entry.source_kind !== kindFilter) return false;
      if (sourceGroupFilter) {
        const effectiveGroup =
          entry.source_group ||
          (entry.source_kind === 'verificacion_periodistica' ? 'verificacion' : 'publico');
        if (effectiveGroup !== sourceGroupFilter) return false;
      }
      if (provinceFilter && entry.province !== provinceFilter) return false;
      return true;
    })
      .sort((a, b) => KIND_ORDER[a.source_kind] - KIND_ORDER[b.source_kind] || (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0));
  }, [data, kindFilter, sourceGroupFilter, provinceFilter]);

  const outboundRss = data?.outbound_rss?.length ? data.outbound_rss : DEFAULT_OUTBOUND_RSS;

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setSourceMsg(null);
    setSavingSource(true);
    try {
      const res = await fetch('/api/v1/intelligence/rss-sources', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: newName,
          url: newUrl,
          province: newProvince,
          emergency_type: newType,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo agregar la fuente RSS.');
      setNewName('');
      setNewUrl('');
      setSourceMsg({ kind: 'ok', text: `Fuente "${json.source.name}" agregada.` });
      await loadFeeds();
    } catch (err) {
      setSourceMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Error agregando RSS.' });
    } finally {
      setSavingSource(false);
    }
  };

  const handleRemoveSource = async (id: string) => {
    setSourceMsg(null);
    try {
      const res = await fetch(`/api/v1/intelligence/rss-sources/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo eliminar la fuente.');
      setSourceMsg({ kind: 'ok', text: 'Fuente RSS eliminada.' });
      await loadFeeds();
    } catch (err) {
      setSourceMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Error eliminando RSS.' });
    }
  };

  return (
    <Page>
      <Section
        hint="Primero las emergencias validadas y las verificaciones; después, los boletines."
        actions={<Button variant="quiet" icon={RefreshCw} busy={loading} onClick={() => { if (!loading) void loadFeeds(); }}>{loading ? 'Actualizando…' : 'Actualizar'}</Button>}
      >
        <Toolbar>
          <SelectField label="Origen" value={sourceGroupFilter} onChange={(e) => setSourceGroupFilter(e.target.value)}>
            <option value="">Todos</option>
            <option value="publico">Fuentes oficiales</option>
            <option value="privado">Medios privados</option>
            <option value="verificacion">Verificación</option>
          </SelectField>
          <SelectField label="Tipo" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
            <option value="">Todos</option>
            <option value="emergencia_validada">Emergencias validadas</option>
            <option value="verificacion_periodistica">Verificaciones y desmentidos</option>
            <option value="rss_oficial">Boletines</option>
          </SelectField>
          <SelectField label="Provincia" value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
            <option value="">Todas</option>
            {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </SelectField>
        </Toolbar>

        {error && <LoadError what="las noticias" onRetry={() => void loadFeeds()} />}
        {loading && !data && <Skeleton rows={4} />}
        {data && filteredEntries.length === 0 && (
          <Empty
            title="No hay noticias con estos filtros"
            action={onOpenVerification && <div><Button variant="quiet" onClick={onOpenVerification}>Ir a Verificación</Button></div>}
          >
            Las emergencias y verificaciones que publique el equipo aparecerán aquí.
          </Empty>
        )}
        {filteredEntries.length > 0 && (
          <List label="Noticias y alertas">
            {filteredEntries.slice(0, limit).map((entry) => {
              const status = entryStatus(entry);
              return (
                <Row
                  key={entry.id}
                  title={entry.title}
                  meta={`${entry.source_name.replace(/ · EMG-\S+$/, '')}. ${entry.province}. ${when(entry.published_at)}`}
                  aside={<Status tone={status.tone}>{status.label}</Status>}
                >
                  <p>{entry.summary}</p>
                  {entry.source_kind === 'emergencia_validada' && <Facts items={[['Tipo de evento', EMERGENCY_CATEGORY_LABELS[entry.emergency_type]], ['Código', entry.source_name.match(/EMG-\S+$/)?.[0]]]} />}
                  <Actions>
                    {entry.url && <OutLink href={entry.url} about={entry.title}>Leer la fuente</OutLink>}
                    {entry.source_kind === 'emergencia_validada' && (
                      <Button variant="quiet" compact onClick={() => onDonateForEmergency(entry.province === 'Ecuador' ? '' : entry.province, entry.emergency_type)}>
                        Donar para esta emergencia
                      </Button>
                    )}
                  </Actions>
                </Row>
              );
            })}
          </List>
        )}
        {filteredEntries.length > limit && (
          <div><Button variant="quiet" onClick={() => setLimit((n) => n + 12)}>Ver más ({filteredEntries.length - limit})</Button></div>
        )}
      </Section>

      <div>
        <More summary={`Fuentes que seguimos${data ? ` (${data.source_checks.length})` : ''}`}>
          <List label="Fuentes">
            {(data?.source_checks || []).map((src) => (
              <Row
                key={src.id}
                title={src.name}
                meta={<span className="break-all">{src.source_group ? `${SOURCE_GROUP_LABELS[src.source_group]}. ` : ''}{src.url}</span>}
                aside={src.status === 'live_rss' ? <Status tone="success">{src.items_count} boletines</Status> : <Status tone="warn">Sin respuesta</Status>}
                actions={!src.builtin && canManageSources && (
                  <Button variant="quiet" compact aria-label={`Quitar ${src.name}`} onClick={() => void handleRemoveSource(src.id)}>Quitar</Button>
                )}
              />
            ))}
          </List>
          {sourceMsg && <Notice tone={sourceMsg.kind === 'ok' ? 'success' : 'danger'} title={sourceMsg.text} live="status" />}
          {canManageSources ? (
            <form onSubmit={handleAddSource} className="adm-section">
              <h3 className="pub-h3">Agregar una fuente</h3>
              <Fields two>
                <TextField label="Nombre" required value={newName} onChange={(e) => setNewName(e.target.value)} />
                <TextField label="Dirección del RSS" type="url" required value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://" />
                <SelectField label="Provincia" value={newProvince} onChange={(e) => setNewProvince(e.target.value)}>
                  <option value="Ecuador">Todo el país</option>
                  {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
                </SelectField>
                <SelectField label="Evento más frecuente" value={newType} onChange={(e) => setNewType(e.target.value as EmergencyTypeId)}>
                  {EMERGENCY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </SelectField>
              </Fields>
              <p className="pub-soft">Para una red social o página sin RSS, usa un puente como FreshRSS o RSSHub y pega aquí su dirección.</p>
              <Actions><Button type="submit" busy={savingSource}>{savingSource ? 'Guardando…' : 'Agregar fuente'}</Button></Actions>
            </form>
          ) : (
            <p className="pub-soft">Para agregar o quitar fuentes, abre tu sesión y mira el panel como periodista verificado o súper administrador.</p>
          )}
        </More>
        <More summary="Recibir estas noticias por RSS">
          <p>Gratis, sin cuenta y sin dar tus datos.</p>
          <List label="Canales RSS">
            {outboundRss.map((feed) => (
              <Row
                key={feed.id}
                title={feed.label}
                actions={<><CopyButton value={`${window.location.origin}${feed.url}`}>Copiar dirección</CopyButton><OutLink href={feed.url} about={feed.label}>Abrir</OutLink></>}
              />
            ))}
          </List>
          <Actions>
            {data && <OutLink href={data.lnd_summary.feed_url}>Datos en .lnd</OutLink>}
            <Button variant="quiet" compact onClick={onOpenReports}>Ir a Informes .lnd</Button>
          </Actions>
        </More>
      </div>
    </Page>
  );
}
