import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  MapPin,
  Phone,
  Route,
  Search,
  ShieldAlert,
} from 'lucide-react';
import ListSkeleton from './shell/ListSkeleton';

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

const CATEGORY_META: Record<TimelineItem['category'], { label: string; colorClass: string }> = {
  acopio: { label: 'Acopio', colorClass: 'text-emerald-700 dark:text-emerald-300' },
  albergue: { label: 'Albergue', colorClass: 'text-sky-700 dark:text-sky-300' },
  necesidad: { label: 'Necesidad', colorClass: 'text-amber-700 dark:text-amber-300' },
  organizacion: { label: 'Organización', colorClass: 'text-indigo-700 dark:text-indigo-300' },
  alerta: { label: 'Alerta', colorClass: 'text-rose-700 dark:text-rose-300' },
  via: { label: 'Vía', colorClass: 'text-orange-700 dark:text-orange-300' },
  actividad_voluntaria: { label: 'Voluntariado', colorClass: 'text-teal-700 dark:text-teal-300' },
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
  }, []);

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
    <section className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Línea de tiempo operativa (UTC-5)
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] max-w-2xl">
            Registro cronológico de alertas, vías, acopios, necesidades y bitácoras voluntarias. Los contactos operativos publicados por centros se muestran sin registro; los casos de Fase 2 y cuentas bancarias quedan aislados.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-muted)] tabular-nums">
          <span>Corte: {data?.summary?.corte_utc5 || '2026-12-22 09:30 UTC-5'}</span>
          <a
            href="/api/v1/public/offline-pack.lnd"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
          >
            Exportar .lnd 1.1 <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {data?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">Eventos públicos</p>
            <p className="mt-1 text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">{data.count}</p>
            <p className="text-xs text-[var(--ink-secondary)]">{data.summary.provincias} provincias con reporte</p>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">Acopios y albergues</p>
            <p className="mt-1 text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">{data.summary.acopios_y_albergues}</p>
            <p className="text-xs text-[var(--ink-secondary)]">Contacto público cuando existe</p>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">Alertas y vías</p>
            <p className="mt-1 text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">{data.summary.alertas_y_vias}</p>
            <p className="text-xs text-[var(--ink-secondary)]">Sincronizadas con panel vial</p>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">Por confirmar</p>
            <p className="mt-1 text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">{data.summary.por_confirmar}</p>
            <p className="text-xs text-[var(--ink-secondary)]">{data.summary.casos_protegidos_fase_2} casos Fase 2 aislados</p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por ciudad, vía, centro, fuente o ID (ej. v-03, Manta)..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
            />
          </div>
          <div className="lg:col-span-3">
            <select
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              aria-label="Filtrar por provincia"
              className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
            >
              <option value="">Todas las provincias</option>
              {provinces.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filtrar por categoría"
              className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
            >
              <option value="">Todo tipo</option>
              {Object.entries(CATEGORY_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2 flex items-center">
            <button
              type="button"
              onClick={() => setOnlyVerify((v) => !v)}
              className={`w-full min-h-[42px] px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                onlyVerify
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Por confirmar
            </button>
          </div>
        </div>
      </div>

      {loading && groupedByDay.length === 0 && (
        <ListSkeleton
          label="Cargando cronología de eventos"
          rows={4}
          className="space-y-3 pl-4 sm:pl-6"
          rowClassName="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-2.5"
        />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {!loading && !error && groupedByDay.length === 0 && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-8 text-center text-sm text-[var(--ink-secondary)]">
          No hay registros que coincidan con los filtros seleccionados.
        </div>
      )}

      <div className="space-y-8">
        {groupedByDay.map(([dayKey, group]) => (
          <div key={dayKey} className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
                <CalendarClock className="w-4 h-4 text-[var(--accent)]" />
                <span className="inline-block first-letter:uppercase">{group.heading}</span>
              </h3>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                {group.items.length} {group.items.length === 1 ? 'evento' : 'eventos'}
              </span>
            </div>

            <ol className="relative space-y-3 pl-4 sm:pl-6 before:absolute before:left-[7px] sm:before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--border-hairline)]">
              {group.items.map((item) => {
                const cat = CATEGORY_META[item.category];
                return (
                  <li key={item.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[13px] sm:-left-[19px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface-canvas)] bg-[var(--accent)]"
                    />
                    <article className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                            {formatHourUtc5(item.published_at)}
                          </span>
                          <span className={`text-xs font-semibold ${cat.colorClass}`}>
                            {cat.label}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--ink-muted)]">{item.id}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          {item.needs_verification ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Verificar dato
                            </span>
                          ) : item.verification_status === 'verificado_oficial' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Fuente oficial
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                              Reportado por medio
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <h4 className="text-base font-semibold text-[var(--ink-primary)]">{item.title}</h4>
                        <p className="mt-1 text-sm text-[var(--ink-secondary)] leading-relaxed">{item.summary}</p>
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                          {item.province} · {item.city}
                          {item.address_or_ref ? ` — ${item.address_or_ref}` : ''}
                        </span>
                        {item.operating_hours && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                            {item.operating_hours}
                          </span>
                        )}
                        {item.public_contact && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                            <Phone className="w-3.5 h-3.5 text-[var(--accent)]" />
                            Contacto público: {item.public_contact}
                          </span>
                        )}
                        {item.items_or_capacity && (
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                            {item.items_or_capacity}
                          </span>
                        )}
                      </div>

                      {item.alternate_route && (
                        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                          <Route className="w-3.5 h-3.5" />
                          Ruta alterna reportada: {item.alternate_route}
                        </p>
                      )}

                      {item.verification_note && (
                        <p className="inline-flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-200 bg-amber-500/10 rounded-lg px-2.5 py-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{item.verification_note}</span>
                        </p>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)] border-t border-[var(--border-hairline)]/60">
                        <span>Fuente: {item.source_name}</span>
                        {item.source_uri && (
                          <a
                            href={item.source_uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline whitespace-nowrap"
                          >
                            Ver publicación original <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
