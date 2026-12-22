import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  HeartHandshake,
  MapPin,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ECUADOR_PROVINCES, type NeedCategory, type PreviewCenter } from '../types/sitedeck';
import RichDetailPopover from './RichDetailPopover';

export type HelpModeId = 'donate' | 'volunteer' | 'compute' | 'verify';

interface SemanticHit {
  kind: 'center' | 'source' | 'activity';
  id: string;
  title: string;
  subtitle: string;
  province: string;
  sector_or_tier: string;
  score: number;
  matched_terms: string[];
  expanded_concepts: string[];
  href_hash?: string;
}

interface QuickHelpCompassProps {
  centers: PreviewCenter[];
  initialProvince?: string;
  onGoDonate: (province: string) => void;
  onGoVolunteer: (province: string, openWorkerTab?: boolean) => void;
  onGoVerify: () => void;
  onGoInfra: () => void;
  onFocusCenter: (slug: string) => void;
  onSelectProvinceFilter: (province: string) => void;
}

const HELP_MODES: Array<{
  id: HelpModeId;
  label: string;
  hint: string;
  icon: typeof HeartHandshake;
  resources: Array<{ id: string; label: string; category?: NeedCategory }>;
}> = [
  {
    id: 'donate',
    label: 'Donar insumos',
    hint: 'Aportes físicos verificables',
    icon: HeartHandshake,
    resources: [
      { id: 'agua', label: 'Agua potable', category: 'agua' },
      { id: 'alimentos', label: 'Alimentos / víveres', category: 'alimentos' },
      { id: 'medicina', label: 'Medicinas / higiene', category: 'medicina' },
      { id: 'ropa', label: 'Ropa y cobijas', category: 'ropa' },
      { id: 'veterinaria', label: 'Mascotas / alimento', category: 'veterinaria' },
    ],
  },
  {
    id: 'volunteer',
    label: 'Ir en persona',
    hint: 'Turnos, logística y campo',
    icon: Users,
    resources: [
      { id: 'logistica', label: 'Logística y acopio', category: 'logistica' },
      { id: 'transporte', label: 'Vehículo / 4x4', category: 'logistica' },
      { id: 'rescate', label: 'Apoyo a brigada', category: 'rescate' },
      { id: 'salud', label: 'Primeros auxilios', category: 'medicina' },
    ],
  },
  {
    id: 'compute',
    label: 'Prestar PC o móvil',
    hint: 'Verificación remota con autoría',
    icon: Cpu,
    resources: [
      { id: 'fuentes', label: 'Revisar fuentes en cuarentena' },
      { id: 'extract', label: 'Extraer texto de avisos' },
      { id: 'duplicados', label: 'Detectar duplicados' },
      { id: 'offline', label: 'Sincronizar datos offline' },
    ],
  },
  {
    id: 'verify',
    label: 'Reportar o verificar',
    hint: 'Vías, daños o rumores',
    icon: ShieldCheck,
    resources: [
      { id: 'infra', label: 'Vía cerrada / puente / daño' },
      { id: 'noticia', label: 'Enlace o foto de redes' },
      { id: 'emergencia', label: 'Fuente oficial nueva' },
    ],
  },
];

export default function QuickHelpCompass({
  centers,
  initialProvince = '',
  onGoDonate,
  onGoVolunteer,
  onGoVerify,
  onGoInfra,
  onFocusCenter,
  onSelectProvinceFilter,
}: QuickHelpCompassProps) {
  const [mode, setMode] = useState<HelpModeId>('donate');
  const [resourceId, setResourceId] = useState<string>('agua');
  const [province, setProvince] = useState<string>(initialProvince);
  const [smartQuery, setSmartQuery] = useState<string>('');
  const [searchHits, setSearchHits] = useState<SemanticHit[]>([]);
  const [concepts, setConcepts] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);

  const activeModeSpec = HELP_MODES.find((m) => m.id === mode) || HELP_MODES[0];

  const handleSelectMode = (nextMode: HelpModeId) => {
    setMode(nextMode);
    const nextSpec = HELP_MODES.find((m) => m.id === nextMode);
    if (nextSpec?.resources[0]) {
      setResourceId(nextSpec.resources[0].id);
    }
  };

  // Debounced in-process semantic search (zvec / ontology-inspired)
  useEffect(() => {
    const trimmed = smartQuery.trim();
    if (trimmed.length < 2) {
      setSearchHits([]);
      setConcepts([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '5' });
        if (province) params.set('province', province);
        const res = await fetch(`/api/v1/search/semantic?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            hits?: SemanticHit[];
            expanded_concepts?: string[];
          };
          const hits = Array.isArray(data.hits) ? data.hits : [];
          setSearchHits(hits);
          setConcepts(Array.isArray(data.expanded_concepts) ? data.expanded_concepts : []);
        }
      } catch {
        setSearchHits([]);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [smartQuery, province]);

  // Instant zero-latency matching over live verified centers (State/MTDH priority first)
  const matchedCenters = useMemo(() => {
    const selectedResource = activeModeSpec.resources.find((r) => r.id === resourceId);
    const needCategory = selectedResource?.category;

    const pool = centers.filter((c) => {
      if (province && c.province !== province) return false;
      if (needCategory && (mode === 'donate' || mode === 'volunteer')) {
        const hasNeed = c.needs.some((n) => n.category === needCategory && n.urgency !== 'cubierta');
        if (hasNeed) return true;
        // Keep official state points reachable even if their general catalog doesn't list the exact tag
        return c.sector === 'publico';
      }
      return true;
    });

    const scored = pool.map((c) => {
      let score = c.sector === 'publico' ? 40 : c.sector === 'privado' ? 20 : c.sector === 'ong' ? 15 : 5;
      if (needCategory) {
        if (c.needs.some((n) => n.category === needCategory && n.urgency === 'critica')) score += 30;
        else if (c.needs.some((n) => n.category === needCategory && n.urgency === 'alta')) score += 20;
        else if (c.needs.some((n) => n.category === needCategory)) score += 10;
      }
      if (c.operational_status === 'activo') score += 5;
      return { center: c, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 3).map((x) => x.center);
  }, [centers, province, mode, resourceId, activeModeSpec]);

  const handlePrimaryAction = () => {
    if (province) onSelectProvinceFilter(province);
    if (mode === 'donate') {
      onGoDonate(province);
    } else if (mode === 'volunteer') {
      onGoVolunteer(province, false);
    } else if (mode === 'compute') {
      onGoVolunteer(province, true);
    } else if (resourceId === 'infra') {
      onGoInfra();
    } else {
      onGoVerify();
    }
  };

  const primaryLabel =
    mode === 'donate'
      ? 'Crear donación con QR'
      : mode === 'volunteer'
        ? 'Registrarme y anotar horas'
        : mode === 'compute'
          ? 'Abrir tareas para mi equipo'
          : resourceId === 'infra'
            ? 'Reportar daño o vía cerrada'
            : 'Verificar enlace o fuente';

  return (
    <section
      aria-labelledby="quick-help-heading"
      className="surface-panel p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1 max-w-2xl">
          <p className="text-xs font-medium text-[var(--accent-ink)]">
            Asistente de acción inmediata
          </p>
          <h2 id="quick-help-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
            ¿Quieres ayudar? Elige cómo, con qué y dónde
          </h2>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            Priorizamos siempre puntos públicos oficiales del Estado y registramos cada aporte con recibo verificable para que el trabajo de nadie se pierda ni se duplique.
          </p>
        </div>

        {/* Fast natural-language search wired to /api/v1/search/semantic */}
        <div className="w-full lg:w-80 space-y-1">
          <label className="relative block">
            <span className="sr-only">Buscar por necesidad o ciudad</span>
            <Search
              className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={smartQuery}
              onChange={(e) => setSmartQuery(e.target.value)}
              placeholder="Ej. botellones Manabí, insulina, 4x4..."
              className="nb-input w-full pl-9 pr-3 py-2.5 text-sm min-h-[44px]"
            />
          </label>
          {concepts.length > 0 && (
            <p className="text-[11px] text-[var(--ink-muted)]">
              Conceptos relacionados: {concepts.join(' · ')}
            </p>
          )}
        </div>
      </div>

      {/* Live semantic search hits when typing */}
      {smartQuery.trim().length >= 2 && (
        <div className="border-b border-[var(--border-hairline)] pb-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              {searching ? 'Buscando en índice local...' : `Resultados rápidos (${searchHits.length})`}
            </span>
            <button
              type="button"
              onClick={() => setSmartQuery('')}
              className="underline underline-offset-2 hover:text-[var(--ink-primary)] cursor-pointer"
            >
              Limpiar
            </button>
          </div>
          {searchHits.length === 0 && !searching ? (
            <p className="text-xs text-[var(--ink-muted)]">
              Sin coincidencias directas para «{smartQuery}». Prueba con una provincia o categoría como agua, medicina o albergue.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)]">
              {searchHits.map((hit) => {
                const center = hit.kind === 'center' ? centers.find((c) => c.slug === hit.id) : undefined;
                return (
                <li key={`${hit.kind}:${hit.id}`} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ink-primary)] truncate">
                      {hit.title}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] truncate">
                      {hit.sector_or_tier} · {hit.province} · {hit.subtitle}
                    </p>
                  </div>
                  <RichDetailPopover
                    label={`Datos completos de ${hit.title}`}
                    title={hit.title}
                    media={center?.media}
                    photos={center?.photos}
                    align="right"
                    fields={[
                      { label: 'Provincia', value: hit.province },
                      { label: 'Cantón', value: center?.canton || '' },
                      { label: 'Verificación', value: center?.verification_tier || hit.sector_or_tier },
                      { label: 'Fuente', value: center?.source_label || center?.official_source_url || hit.subtitle },
                      { label: 'Actualización', value: center?.last_confirmed_at || '' },
                      {
                        label: 'Necesidades',
                        value: center?.needs.map((n) => `${n.item_name} (${n.urgency})`).join('; ') || '',
                      },
                    ]}
                  />
                  {hit.kind === 'center' && (
                    <button
                      type="button"
                      onClick={() => onFocusCenter(hit.id)}
                      className="text-xs font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] px-2"
                    >
                      Ver punto
                    </button>
                  )}
                  {hit.kind === 'source' && (
                    <button
                      type="button"
                      onClick={onGoVerify}
                      className="text-xs font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] px-2"
                    >
                      Revisar fuente
                    </button>
                  )}
                </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* 3-step selector grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Step 1: ¿Cómo? */}
        <div className="lg:col-span-5 space-y-2.5">
          <p className="text-xs font-semibold text-[var(--ink-secondary)]">
            01. ¿Cómo quieres ayudar?
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {HELP_MODES.map((item) => {
              const Icon = item.icon;
              const selected = item.id === mode;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectMode(item.id)}
                  className={`text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer min-h-[56px] flex items-start gap-2.5 ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-snug text-[var(--ink-primary)]">
                      {item.label}
                    </span>
                    <span className="block text-[11px] text-[var(--ink-muted)] leading-snug">
                      {item.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: ¿Con qué? */}
        <div className="lg:col-span-4 space-y-2.5">
          <p className="text-xs font-semibold text-[var(--ink-secondary)]">
            02. ¿Con qué cuentas?
          </p>
          <div className="flex flex-wrap gap-2">
            {activeModeSpec.resources.map((res) => {
              const active = res.id === resourceId;
              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setResourceId(res.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer min-h-[40px] whitespace-nowrap ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft-strong)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {res.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: ¿Dónde? + Primary Action */}
        <div className="lg:col-span-3 space-y-3">
          <label className="block space-y-2 text-xs font-semibold text-[var(--ink-secondary)]">
            <span>03. ¿Dónde?</span>
            <select
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className="nb-input w-full px-3 py-2.5 text-sm font-normal min-h-[44px]"
            >
              <option value="">Todo Ecuador (prioridad oficial)</option>
              {ECUADOR_PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="nb-btn nb-btn-primary w-full px-4 py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer min-h-[46px] whitespace-nowrap"
          >
            <span>{primaryLabel}</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Live matched destinations strip (clean hairline list, zero card-in-card clutter) */}
      {(mode === 'donate' || mode === 'volunteer') && (
        <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            Puntos verificados recomendados{province ? ` en ${province}` : ' (orden oficial: Estado primero)'}
          </p>
          {matchedCenters.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              No hay puntos cargados aún para esa provincia. Prueba con otra o abre el directorio completo.
            </p>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
              {matchedCenters.map((center) => (
                <li
                  key={center.slug}
                  className="flex flex-col justify-between gap-2 pb-2 md:pb-0 border-b md:border-b-0 border-[var(--border-hairline)]"
                >
                  <div className="space-y-0.5">
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {center.sector === 'publico' ? 'Oficial, Estado' : center.sector}, {center.province}
                    </p>
                    <p className="text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                      {center.name}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] inline-flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{center.canton}, {center.address_line}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFocusCenter(center.slug)}
                    className="w-fit text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                  >
                    Ver ficha y horario
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {mode === 'compute' && (
        <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--ink-secondary)]">
          <p className="max-w-3xl leading-relaxed">
            Tu computador o teléfono puede reclamar tareas cortas (verificar fuentes en cuarentena, extraer texto limpio de avisos o detectar duplicados). Cada entrega queda sellada con hash SHA-256 y tu código público para proteger tu autoría.
          </p>
          <button
            type="button"
            onClick={() => onGoVolunteer(province, true)}
            className="text-xs font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver cola de tareas
          </button>
        </div>
      )}

      {mode === 'verify' && (
        <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--ink-secondary)]">
          <p className="max-w-3xl leading-relaxed">
            Ningún reporte ciudadano o extracción automática se publica sin revisión humana. Si detectas una vía cerrada, peligro médico o desinformación, compártelo con fuente y fecha.
          </p>
          <button
            type="button"
            onClick={onGoVerify}
            className="text-xs font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Abrir mesa de verificación
          </button>
        </div>
      )}
    </section>
  );
}
