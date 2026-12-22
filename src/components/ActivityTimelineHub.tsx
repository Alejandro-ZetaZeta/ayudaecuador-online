import { useEffect, useMemo, useState } from 'react';
import { place } from './centerWords';
import {
  Check, Empty, Facts, List, LoadError, Notice, OutLink, Page, Row, Section, SelectField, Skeleton, Status, TextField, Toolbar,
} from './ui/admin';

interface TimelineItem {
  id: string;
  category:
    | 'acopio'
    | 'albergue'
    | 'necesidad'
    | 'organizacion'
    | 'alerta'
    | 'via'
    | 'actividad_voluntaria';
  title: string;
  summary: string;
  province: string;
  city: string;
  address_or_ref: string | null;
  public_contact: string | null;
  operating_hours: string | null;
  items_or_capacity: string | null;
  confidence: 'alta' | 'media' | 'baja';
  verification_status: 'verificado_oficial' | 'reportado_medio' | 'por_confirmar';
  needs_verification: boolean;
  verification_note: string | null;
  alternate_route: string | null;
  source_name: string;
  source_uri: string;
  published_at: string;
}

interface TimelineResponse {
  cutoff_utc5: string;
  summary: {
    total_records: number;
    acopios_y_albergues: number;
    necesidades: number;
    organizaciones: number;
    alertas_y_vias: number;
    casos_protegidos_fase_2: number;
    por_confirmar: number;
    provincias: number;
    corte_utc5: string;
  };
  count: number;
  items: TimelineItem[];
}

const CATEGORY_LABEL: Record<TimelineItem['category'], string> = {
  acopio: 'Acopio', albergue: 'Albergue', necesidad: 'Necesidad', organizacion: 'Organización', alerta: 'Alerta', via: 'Vía',
  actividad_voluntaria: 'Voluntariado',
};

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Fecha por confirmar';
  return new Intl.DateTimeFormat('es-EC', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Guayaquil',
  }).format(d);
}

function formatHourUtc5(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return new Intl.DateTimeFormat('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Guayaquil',
  }).format(d);
}

function formatDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Guayaquil',
  }).format(d);
}

export function ActivityTimelineHub() {
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [province, setProvince] = useState('');
  const [category, setCategory] = useState('');
  const [onlyVerify, setOnlyVerify] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch('/api/v1/timeline')
      .then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar la línea de tiempo.');
        return res.json();
      })
      .then((json: TimelineResponse) => {
        if (active) setData(json);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Error de red.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const provinces = useMemo(() => {
    const set = new Set<string>();
    for (const item of data?.items || []) set.add(item.province);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.items || []).filter((item) => {
      if (province && item.province !== province) return false;
      if (category && item.category !== category) return false;
      if (onlyVerify && !item.needs_verification) return false;
      if (q) {
        const hay = `${item.id} ${item.title} ${item.summary} ${item.province} ${item.city} ${item.address_or_ref || ''} ${item.source_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, query, province, category, onlyVerify]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, { heading: string; items: TimelineItem[] }>();
    for (const item of filtered) {
      const key = formatDayKey(item.published_at);
      if (!map.has(key)) {
        map.set(key, { heading: formatDayHeading(item.published_at), items: [] });
      }
      map.get(key)!.items.push(item);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  return (
    <Page>
      <Toolbar>
        <TextField label="Buscar" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ciudad, vía, centro o fuente" />
        <SelectField label="Provincia" value={province} onChange={(e) => setProvince(e.target.value)}>
          <option value="">Todas</option>
          {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
        </SelectField>
        <SelectField label="Tipo" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </SelectField>
        <Check label="Solo por confirmar" checked={onlyVerify} onChange={(e) => setOnlyVerify(e.target.checked)} />
      </Toolbar>

      {data && (
        <p className="pub-soft" role="status">
          {filtered.length} {filtered.length === 1 ? 'publicación' : 'publicaciones'}. {data.summary.por_confirmar} por confirmar en total.
          {data.summary.corte_utc5 && ` Datos hasta ${data.summary.corte_utc5}.`}{' '}
          <OutLink href="/api/v1/public/offline-pack.lnd">Descargar todo (.lnd)</OutLink>
        </p>
      )}
      {loading && <Skeleton rows={5} />}
      {error && <LoadError what="la cronología" onRetry={() => setAttempt((n) => n + 1)} />}
      {!loading && !error && groupedByDay.length === 0 && <Empty title="Nada coincide con estos filtros">Prueba con otra provincia o borra la búsqueda.</Empty>}

      {groupedByDay.map(([dayKey, group]) => (
        <Section key={dayKey} title={<span className="adm-day">{group.heading}</span>}>
          <List>
            {group.items.map((item) => (
              <Row
                key={item.id}
                title={item.title}
                meta={`${formatHourUtc5(item.published_at)}. ${CATEGORY_LABEL[item.category]}. ${place(item.city, item.province)}`}
                aside={item.needs_verification
                  ? <Status tone="warn">Por confirmar</Status>
                  : item.verification_status === 'verificado_oficial' ? <Status tone="success">Fuente oficial</Status> : <Status>Publicado en medios</Status>}
              >
                {item.verification_note && <Notice tone="warn" title={item.verification_note} />}
                <p>{item.summary}</p>
                <Facts items={[
                  ['Dirección', item.address_or_ref],
                  ['Horario', item.operating_hours],
                  ['Contacto público', item.public_contact],
                  ['Artículos o cupo', item.items_or_capacity],
                  ['Ruta alterna', item.alternate_route],
                  ['Fuente', item.source_uri ? <OutLink href={item.source_uri} about={item.title}>{item.source_name}</OutLink> : item.source_name],
                  ['Código', item.id],
                ]} />
              </Row>
            ))}
          </List>
        </Section>
      ))}
    </Page>
  );
}
