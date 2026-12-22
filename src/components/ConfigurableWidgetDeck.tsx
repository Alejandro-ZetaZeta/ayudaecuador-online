import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CloudOff,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Maximize2,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
  Wifi,
} from 'lucide-react';
import type { PreviewCenter } from '../types/sitedeck';
import { ArchitectureGraph } from './ArchitectureGraph';
import { ActionMenu, InfoTooltip } from './ui/CompositePrimitives';

export type WidgetId =
  | 'metrics'
  | 'urgent_needs'
  | 'quick_actions'
  | 'sync_status'
  | 'ontology_overview'
  | 'architecture_preview';

interface WidgetConfig {
  id: WidgetId;
  visible: boolean;
  wide: boolean;
}

const LAYOUT_KEY = 'ayudaec_widget_layout_v2';
const ALL_WIDGET_IDS: WidgetId[] = [
  'metrics',
  'quick_actions',
  'urgent_needs',
  'sync_status',
  'ontology_overview',
  'architecture_preview',
];

const WIDGET_META: Record<
  WidgetId,
  { title: string; subtitle: string; tooltip: string; targetView?: string }
> = {
  metrics: {
    title: 'Resumen operativo',
    subtitle: 'Entidades activas, urgencias críticas y cobertura provincial',
    tooltip: 'Contadores agregados en vivo de los centros oficiales verificados cargados en este panel.',
    targetView: 'centers',
  },
  quick_actions: {
    title: 'Accesos rápidos',
    subtitle: 'Atajos a donaciones, voluntarios, ontología, reportes IA y docs',
    tooltip: 'Salta directamente al módulo operativo o a la documentación completa sin buscar en el menú.',
  },
  urgent_needs: {
    title: 'Urgencias críticas hoy',
    subtitle: 'Insumos prioritarios reportados por centros verificados',
    tooltip: 'Haz clic en cualquier necesidad para enfocar ese centro directamente en el mapa y directorio.',
    targetView: 'centers',
  },
  sync_status: {
    title: 'Conexión y datos offline',
    subtitle: 'Estado de red, cola local de voluntarios y copia .lnd guardada',
    tooltip: 'Monitorea la cola guardada en el dispositivo para sincronizar al recuperar conectividad.',
    targetView: 'mesh',
  },
  ontology_overview: {
    title: 'Ontología y reportes IA',
    subtitle: 'Tipos operativos registrados, relaciones y cobertura multi-entidad',
    tooltip: 'Conecta con el estudio dinámico de reportes (autogestionado con Gemini) y las reglas de estado por tipo.',
    targetView: 'ontology',
  },
  architecture_preview: {
    title: 'Mapa rápido de arquitectura',
    subtitle: 'Topología federada de 4 capas y firewall Fase 2',
    tooltip: 'Vista compacta interactiva: haz clic en cualquier nodo para abrir sus variables ENV y reglas.',
    targetView: 'stack',
  },
};

const DEFAULT_LAYOUT: WidgetConfig[] = [
  { id: 'metrics', visible: true, wide: false },
  { id: 'quick_actions', visible: true, wide: false },
  { id: 'urgent_needs', visible: true, wide: false },
  { id: 'sync_status', visible: true, wide: false },
  { id: 'ontology_overview', visible: true, wide: true },
  { id: 'architecture_preview', visible: false, wide: true },
];

const PRESET_LAYOUTS: Record<'citizen' | 'field' | 'coord', { label: string; layout: WidgetConfig[] }> = {
  citizen: {
    label: 'Ciudadano',
    layout: DEFAULT_LAYOUT,
  },
  field: {
    label: 'Campo / móvil',
    layout: [
      { id: 'quick_actions', visible: true, wide: true },
      { id: 'sync_status', visible: true, wide: false },
      { id: 'urgent_needs', visible: true, wide: false },
      { id: 'metrics', visible: false, wide: false },
      { id: 'ontology_overview', visible: false, wide: true },
      { id: 'architecture_preview', visible: false, wide: true },
    ],
  },
  coord: {
    label: 'Coordinación',
    layout: [
      { id: 'metrics', visible: true, wide: true },
      { id: 'ontology_overview', visible: true, wide: true },
      { id: 'urgent_needs', visible: true, wide: false },
      { id: 'sync_status', visible: true, wide: false },
      { id: 'architecture_preview', visible: true, wide: true },
      { id: 'quick_actions', visible: true, wide: true },
    ],
  },
};

function readLayout(): WidgetConfig[] {
  if (typeof window === 'undefined') return DEFAULT_LAYOUT;
  try {
    const raw = window.localStorage.getItem(LAYOUT_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as WidgetConfig[];
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT;
    const validIds = new Set<WidgetId>(ALL_WIDGET_IDS);
    const cleaned = parsed.filter((item) => item && validIds.has(item.id));
    for (const fallback of DEFAULT_LAYOUT) {
      if (!cleaned.some((c) => c.id === fallback.id)) cleaned.push(fallback);
    }
    return cleaned;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function readOfflineMeta(): { queueCount: number; packBlocks: number | null; packSavedAt: string | null } {
  if (typeof window === 'undefined') return { queueCount: 0, packBlocks: null, packSavedAt: null };
  let queueCount = 0;
  let packBlocks: number | null = null;
  let packSavedAt: string | null = null;
  try {
    const qRaw = window.localStorage.getItem('ayudaec_offline_volunteer_queue');
    if (qRaw) {
      const q = JSON.parse(qRaw);
      if (Array.isArray(q)) queueCount = q.length;
    }
  } catch {
    // ignore
  }
  try {
    const pRaw = window.localStorage.getItem('ayudaec_lnd_offline_pack');
    if (pRaw) {
      const p = JSON.parse(pRaw) as { blockCount?: number; savedAt?: string };
      if (typeof p.blockCount === 'number') packBlocks = p.blockCount;
      if (typeof p.savedAt === 'string') packSavedAt = p.savedAt;
    }
  } catch {
    // ignore
  }
  return { queueCount, packBlocks, packSavedAt };
}

interface OntologySnapshot {
  totals: {
    entity_types: number;
    verified_centers: number;
    intake_items: number;
    edges: number;
  };
  by_type: Array<{ id: string; label: string; total: number }>;
}

interface ConfigurableWidgetDeckProps {
  centers: PreviewCenter[];
  editing: boolean;
  highlightedWidgetId?: WidgetId | null;
  onToggleEditing: () => void;
  onNavigateTab: (
    target:
      | 'donate'
      | 'volunteers'
      | 'news'
      | 'verification'
      | 'reports'
      | 'reunification'
      | 'ontology'
      | 'stack'
  ) => void;
  onNavigateView?: (view: string) => void;
  onFocusCenter: (slug: string) => void;
}

export default function ConfigurableWidgetDeck({
  centers,
  editing,
  highlightedWidgetId,
  onToggleEditing,
  onNavigateTab,
  onNavigateView,
  onFocusCenter,
}: ConfigurableWidgetDeckProps) {
  const [layout, setLayout] = useState<WidgetConfig[]>(readLayout);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [overId, setOverId] = useState<WidgetId | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [offlineMeta, setOfflineMeta] = useState(readOfflineMeta);
  const [ontologySnap, setOntologySnap] = useState<OntologySnapshot | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Ignore quota errors
    }
  }, [layout]);

  // Ensure a jumped-to hidden widget becomes visible so the user always lands on it
  useEffect(() => {
    if (!highlightedWidgetId) return;
    setLayout((prev) =>
      prev.some((w) => w.id === highlightedWidgetId && !w.visible)
        ? prev.map((w) => (w.id === highlightedWidgetId ? { ...w, visible: true } : w))
        : prev
    );
  }, [highlightedWidgetId]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const refreshMeta = () => setOfflineMeta(readOfflineMeta());
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', refreshMeta);
    window.addEventListener('storage', refreshMeta);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', refreshMeta);
      window.removeEventListener('storage', refreshMeta);
    };
  }, []);

  useEffect(() => {
    fetch('/api/v1/ontology/reports/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.totals) setOntologySnap(data);
      })
      .catch(() => {
        /* keep quiet if offline */
      });
  }, []);

  const stats = useMemo(() => {
    const activeCenters = centers.filter((c) => c.operational_status === 'activo').length;
    const criticalNeeds = centers.reduce(
      (sum, c) => sum + c.needs.filter((n) => n.urgency === 'critica').length,
      0
    );
    const provincesCovered = new Set(centers.map((c) => c.province)).size;
    return { activeCenters, criticalNeeds, provincesCovered };
  }, [centers]);

  const topUrgentNeeds = useMemo(() => {
    const rows: Array<{
      centerSlug: string;
      centerName: string;
      province: string;
      itemName: string;
      qty: string;
    }> = [];
    for (const c of centers) {
      for (const n of c.needs) {
        if (n.urgency === 'critica') {
          rows.push({
            centerSlug: c.slug,
            centerName: c.name,
            province: c.province,
            itemName: n.item_name,
            qty: String(n.quantity_needed),
          });
        }
      }
    }
    return rows.slice(0, 4);
  }, [centers]);

  const moveWidget = (index: number, delta: -1 | 1) => {
    setLayout((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const reorderByIds = (sourceId: WidgetId, targetId: WidgetId) => {
    if (sourceId === targetId) return;
    setLayout((prev) => {
      const fromIdx = prev.findIndex((w) => w.id === sourceId);
      const toIdx = prev.findIndex((w) => w.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const toggleVisible = (id: WidgetId) => {
    setLayout((prev) => prev.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const toggleWide = (id: WidgetId) => {
    setLayout((prev) => prev.map((w) => (w.id === id ? { ...w, wide: !w.wide } : w)));
  };

  const handleDragStart = (e: DragEvent<HTMLElement>, id: WidgetId) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>, id: WidgetId) => {
    if (!editing) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (overId !== id) setOverId(id);
  };

  const handleDrop = (e: DragEvent<HTMLElement>, targetId: WidgetId) => {
    if (!editing) return;
    e.preventDefault();
    const sourceId = (e.dataTransfer.getData('text/plain') || dragId) as WidgetId | '';
    if (sourceId && sourceId in WIDGET_META) {
      reorderByIds(sourceId as WidgetId, targetId);
    }
    setDragId(null);
    setOverId(null);
  };

  const displayedWidgets = editing ? layout : layout.filter((w) => w.visible);

  const renderWidgetBody = (id: WidgetId) => {
    if (id === 'metrics') {
      return (
        <dl className="grid grid-cols-3 gap-4 pt-1">
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Entidades</dt>
            <dd className="text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {stats.activeCenters}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Críticas</dt>
            <dd className="text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {stats.criticalNeeds}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Provincias</dt>
            <dd className="text-2xl font-bold tabular-nums text-[var(--ink-primary)]">
              {stats.provincesCovered}
            </dd>
          </div>
        </dl>
      );
    }

    if (id === 'urgent_needs') {
      if (topUrgentNeeds.length === 0) {
        return (
          <p className="text-xs text-[var(--ink-muted)]">
            No hay necesidades críticas registradas en este momento.
          </p>
        );
      }
      return (
        <ul className="space-y-2">
          {topUrgentNeeds.map((row, idx) => (
            <li
              key={`${row.centerSlug}-${row.itemName}-${idx}`}
              className="flex items-center justify-between gap-3 text-xs border-b border-[var(--border-hairline)] last:border-b-0 pb-2 last:pb-0"
            >
              <button
                type="button"
                onClick={() => onFocusCenter(row.centerSlug)}
                className="text-left hover:underline cursor-pointer min-w-0"
              >
                <span className="font-medium text-[var(--ink-primary)] block truncate">
                  {row.itemName}
                </span>
                <span className="text-[var(--ink-muted)] block truncate">
                  {row.centerName} · {row.province}
                </span>
              </button>
              <span className="tabular-nums font-semibold text-rose-700 dark:text-rose-300 shrink-0">
                {row.qty}
              </span>
            </li>
          ))}
        </ul>
      );
    }

    if (id === 'quick_actions') {
      return (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('donate')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            Donar y QR
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('volunteers')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            Voluntarios
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('ontology')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            Ontología y Atlas
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            Reportes .lnd / IA
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('verification')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            Verificar noticia
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('stack')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer"
          >
            ENV y docs EmDash
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reunification')}
            className="min-h-[40px] nb-btn px-3 py-2 text-xs text-left cursor-pointer col-span-2"
          >
            Personas y mascotas (protegido Fase 2)
          </button>
        </div>
      );
    }

    if (id === 'ontology_overview') {
      return (
        <div className="space-y-3">
          {ontologySnap ? (
            <>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[var(--ink-muted)]">Tipos activos</dt>
                  <dd className="text-lg font-bold tabular-nums text-[var(--ink-primary)]">
                    {ontologySnap.totals.entity_types}
                  </dd>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[var(--ink-muted)]">Centros oficiales</dt>
                  <dd className="text-lg font-bold tabular-nums text-[var(--ink-primary)]">
                    {ontologySnap.totals.verified_centers}
                  </dd>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[var(--ink-muted)]">Cola adaptativa</dt>
                  <dd className="text-lg font-bold tabular-nums text-[var(--ink-primary)]">
                    {ontologySnap.totals.intake_items}
                  </dd>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[var(--ink-muted)]">Aristas grafo</dt>
                  <dd className="text-lg font-bold tabular-nums text-[var(--ink-primary)]">
                    {ontologySnap.totals.edges}
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
                {ontologySnap.by_type.slice(0, 6).map((t) => (
                  <span key={t.id} className="tabular-nums">
                    <strong className="text-[var(--ink-primary)]">{t.total}</strong> {t.label}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              Cargando resumen de ontología desde /api/v1/ontology/reports/summary...
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('ontology')}
              className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Gestionar tipos y Atlas <ExternalLink className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Abrir estudio dinámico IA <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      );
    }

    if (id === 'architecture_preview') {
      return <ArchitectureGraph compact onNavigateView={onNavigateView} />;
    }

    return (
      <div className="space-y-2.5 text-xs">
        <div className="flex items-center gap-2 text-[var(--ink-primary)] font-medium">
          {isOnline ? (
            <Wifi className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
          ) : (
            <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          )}
          <span>{isOnline ? 'Conexión activa' : 'Modo sin conexión'}</span>
        </div>
        <p className="text-[var(--ink-secondary)] tabular-nums">
          Cola local de voluntarios: <strong className="text-[var(--ink-primary)]">{offlineMeta.queueCount}</strong> pendientes
        </p>
        <p className="text-[var(--ink-secondary)]">
          Copia offline <code className="font-mono">.lnd</code>:{' '}
          {offlineMeta.packBlocks !== null ? (
            <strong className="text-[var(--ink-primary)] tabular-nums">
              {offlineMeta.packBlocks} bloques guardados
            </strong>
          ) : (
            'aún no descargada'
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href="/api/v1/feeds/all.rss"
            target="_blank"
            rel="noreferrer"
            className="text-[var(--accent)] hover:underline font-medium"
          >
            RSS 2.0
          </a>
          <a
            href="/api/v1/public/offline-pack.lnd"
            target="_blank"
            rel="noreferrer"
            className="text-[var(--accent)] hover:underline font-medium"
          >
            Descargar .lnd
          </a>
        </div>
      </div>
    );
  };

  return (
    <section aria-labelledby="widgets-deck-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <h2
              id="widgets-deck-heading"
              className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]"
            >
              Paneles configurables
            </h2>
            <InfoTooltip
              title="Tablero móvil y persistente"
              text="Usa el menú de tres puntos en cada tarjeta para mover, ampliar u ocultar paneles en cualquier momento, o entra en Personalizar para arrastrarlos con el ratón."
            />
          </div>
          {editing && (
            <p className="text-xs text-[var(--ink-secondary)]">
              Arrastra los paneles o usa Subir / Bajar. Los cambios se guardan automáticamente en este navegador.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editing && (
            <>
              {(Object.keys(PRESET_LAYOUTS) as Array<keyof typeof PRESET_LAYOUTS>).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLayout(PRESET_LAYOUTS[key].layout)}
                  className="min-h-[38px] nb-btn px-2.5 py-1.5 text-xs cursor-pointer"
                >
                  {PRESET_LAYOUTS[key].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLayout(DEFAULT_LAYOUT)}
                className="min-h-[38px] nb-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Restablecer
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleEditing}
            aria-pressed={editing}
            className={`min-h-[38px] nb-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer ${
              editing ? 'nb-btn-primary' : ''
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            {editing ? 'Listo' : 'Personalizar paneles'}
          </button>
        </div>
      </div>

      {displayedWidgets.length === 0 ? (
        <div className="surface-panel p-5 text-xs text-[var(--ink-secondary)] flex items-center justify-between gap-3">
          <span>Has ocultado todos los paneles rápidos.</span>
          <button
            type="button"
            onClick={onToggleEditing}
            className="min-h-[38px] nb-btn px-3 py-1.5 text-xs cursor-pointer"
          >
            Mostrar paneles
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedWidgets.map((cfg) => {
            const fullIndex = layout.findIndex((w) => w.id === cfg.id);
            const meta = WIDGET_META[cfg.id];
            const isOver = overId === cfg.id && dragId !== cfg.id;
            const isHighlighted = highlightedWidgetId === cfg.id;

            return (
              <article
                key={cfg.id}
                id={`widget-${cfg.id}`}
                draggable={editing}
                onDragStart={(e) => handleDragStart(e, cfg.id)}
                onDragOver={(e) => handleDragOver(e, cfg.id)}
                onDrop={(e) => handleDrop(e, cfg.id)}
                onDragEnd={() => {
                  setDragId(null);
                  setOverId(null);
                }}
                className={`surface-panel p-5 space-y-3 scroll-mt-24 transition-shadow ${
                  cfg.wide ? 'md:col-span-2' : ''
                } ${!cfg.visible ? 'opacity-55 border-dashed' : ''} ${
                  isOver || isHighlighted ? 'ring-2 ring-[var(--accent)] border-[var(--accent)]' : ''
                } ${editing ? 'cursor-grab active:cursor-grabbing' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    {editing && (
                      <GripVertical
                        className="w-4 h-4 text-[var(--ink-muted)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                          {meta.title}
                        </h3>
                        <InfoTooltip text={meta.tooltip} />
                      </div>
                      {editing && (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {meta.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {editing && (
                      <>
                        <button
                          type="button"
                          disabled={fullIndex <= 0}
                          onClick={() => moveWidget(fullIndex, -1)}
                          aria-label={`Subir ${meta.title}`}
                          className="nb-btn p-1.5 cursor-pointer disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={fullIndex >= layout.length - 1}
                          onClick={() => moveWidget(fullIndex, 1)}
                          aria-label={`Bajar ${meta.title}`}
                          className="nb-btn p-1.5 cursor-pointer disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWide(cfg.id)}
                          aria-label={cfg.wide ? `Reducir ancho de ${meta.title}` : `Ampliar ancho de ${meta.title}`}
                          className="nb-btn p-1.5 cursor-pointer"
                        >
                          {cfg.wide ? (
                            <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleVisible(cfg.id)}
                          aria-label={cfg.visible ? `Ocultar ${meta.title}` : `Mostrar ${meta.title}`}
                          className="nb-btn p-1.5 cursor-pointer"
                        >
                          {cfg.visible ? (
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </>
                    )}

                    <ActionMenu
                      label={`Opciones de ${meta.title}`}
                      items={[
                        {
                          id: 'up',
                          label: 'Mover arriba',
                          icon: <ArrowUp className="w-3.5 h-3.5" />,
                          disabled: fullIndex <= 0,
                          onSelect: () => moveWidget(fullIndex, -1),
                        },
                        {
                          id: 'down',
                          label: 'Mover abajo',
                          icon: <ArrowDown className="w-3.5 h-3.5" />,
                          disabled: fullIndex >= layout.length - 1,
                          onSelect: () => moveWidget(fullIndex, 1),
                        },
                        {
                          id: 'wide',
                          label: cfg.wide ? 'Reducir a 1 columna' : 'Ampliar a ancho completo',
                          icon: cfg.wide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />,
                          onSelect: () => toggleWide(cfg.id),
                        },
                        {
                          id: 'hide',
                          label: cfg.visible ? 'Ocultar panel' : 'Mostrar panel',
                          icon: cfg.visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />,
                          onSelect: () => toggleVisible(cfg.id),
                        },
                        ...(meta.targetView && onNavigateView
                          ? [
                              {
                                id: 'open',
                                label: 'Abrir módulo completo',
                                icon: <ExternalLink className="w-3.5 h-3.5" />,
                                onSelect: () => onNavigateView(meta.targetView!),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                </div>

                {renderWidgetBody(cfg.id)}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
