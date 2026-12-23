import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Maximize2, Minimize2 } from 'lucide-react';
import type { PreviewCenter } from '../types/sitedeck';
import { ArchitectureGraph } from './ArchitectureGraph';
import { Actions, Button, Facts, List, Row, Status } from './ui/admin';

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

const WIDGET_META: Record<WidgetId, { title: string; targetView?: string }> = {
  metrics: { title: 'Centros', targetView: 'centers' },
  quick_actions: { title: 'Accesos directos' },
  urgent_needs: { title: 'Lo que más falta', targetView: 'centers' },
  sync_status: { title: 'Conexión', targetView: 'mesh' },
  ontology_overview: { title: 'Registros por tipo', targetView: 'ontology' },
  architecture_preview: { title: 'Mapa del sistema (técnico)', targetView: 'stack' },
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
    label: 'Campo',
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
    switch (id) {
      case 'metrics':
        return (
          <Facts items={[['Activos', stats.activeCenters], ['Necesidades críticas', stats.criticalNeeds], ['Provincias', stats.provincesCovered]]} />
        );
      case 'urgent_needs':
        if (topUrgentNeeds.length === 0) return <p className="pub-soft">Ningún centro reporta algo crítico.</p>;
        return (
          <List label="Necesidades críticas">
            {topUrgentNeeds.map((row, idx) => (
              <Row
                key={`${row.centerSlug}-${idx}`}
                title={`${row.itemName}: ${row.qty}`}
                meta={`${row.centerName}, ${row.province}`}
                aside={<Button variant="quiet" compact onClick={() => onFocusCenter(row.centerSlug)}>Ver centro</Button>}
              />
            ))}
          </List>
        );
      case 'quick_actions':
        return (
          <Actions>
            {([
              ['donate', 'Donaciones'],
              ['volunteers', 'Voluntarios'],
              ['verification', 'Verificar una noticia'],
              ['reunification', 'Personas y mascotas'],
              ['news', 'Noticias'],
              ['reports', 'Informes'],
              ['ontology', 'Tipos de datos'],
              ['stack', 'Documentos técnicos'],
            ] as const).map(([target, label]) => (
              <button key={target} type="button" className="pub-link" onClick={() => onNavigateTab(target)}>{label}</button>
            ))}
          </Actions>
        );
      case 'ontology_overview':
        if (!ontologySnap) return <p className="pub-soft" role="status">Cargando…</p>;
        return (
          <>
            <Facts items={ontologySnap.by_type.slice(0, 6).map((t) => [t.label, t.total] as const)} />
            <Actions>
              <button type="button" className="pub-link" onClick={() => onNavigateTab('ontology')}>Configurar tipos ({ontologySnap.totals.entity_types})</button>
              <button type="button" className="pub-link" onClick={() => onNavigateTab('reports')}>Crear un informe</button>
            </Actions>
          </>
        );
      case 'architecture_preview':
        return <ArchitectureGraph compact onNavigateView={onNavigateView} />;
      default:
        return (
          <>
            <Status tone={isOnline ? 'success' : 'warn'}>{isOnline ? 'Con conexión' : 'Sin conexión'}</Status>
            <Facts
              items={[
                ['Por enviar', `${offlineMeta.queueCount} registros de voluntarios`],
                ['Copia en este equipo', offlineMeta.packBlocks !== null ? `${offlineMeta.packBlocks} bloques guardados` : 'Todavía no hay'],
              ]}
            />
            <Actions>
              <a className="pub-link" href="/api/v1/public/offline-pack.lnd" target="_blank" rel="noreferrer">Descargar copia</a>
              <a className="pub-link" href="/api/v1/feeds/all.rss" target="_blank" rel="noreferrer">Noticias por RSS</a>
            </Actions>
          </>
        );
    }
  };

  return (
    <section aria-label="Paneles" className="adm-section">
      <Actions>
        <Button variant="quiet" compact aria-pressed={editing} onClick={onToggleEditing}>{editing ? 'Listo' : 'Elegir paneles'}</Button>
        {editing && (Object.keys(PRESET_LAYOUTS) as Array<keyof typeof PRESET_LAYOUTS>).map((key) => (
          <button key={key} type="button" className="pub-link" onClick={() => setLayout(PRESET_LAYOUTS[key].layout)}>{PRESET_LAYOUTS[key].label}</button>
        ))}
        {editing && <button type="button" className="pub-link" onClick={() => setLayout(DEFAULT_LAYOUT)}>Restablecer</button>}
      </Actions>
      {editing && <p className="pub-hint">Arrastra los paneles o usa los botones. Se guarda en este navegador.</p>}

      {displayedWidgets.length === 0 ? <p className="pub-soft">Ocultaste todos los paneles.</p> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
          {displayedWidgets.map((cfg) => {
            const index = layout.findIndex((w) => w.id === cfg.id);
            const meta = WIDGET_META[cfg.id];
            const marked = highlightedWidgetId === cfg.id || (overId === cfg.id && dragId !== cfg.id);
            const control = (label: string, Icon: typeof Eye, onClick: () => void, disabled = false) => (
              <button type="button" className="adm-icon" aria-label={`${label}: ${meta.title}`} disabled={disabled} onClick={onClick}>
                <Icon size={20} aria-hidden="true" />
              </button>
            );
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
                className={`adm-section scroll-mt-24 rounded-lg ${cfg.wide ? 'md:col-span-2' : ''} ${cfg.visible ? '' : 'opacity-60'} ${marked ? 'bg-[var(--pub-blue-tint)]' : ''} ${editing ? 'cursor-grab' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold">{meta.title}</h3>
                  {editing ? (
                    <span className="flex">
                      {control('Subir', ArrowUp, () => moveWidget(index, -1), index <= 0)}
                      {control('Bajar', ArrowDown, () => moveWidget(index, 1), index >= layout.length - 1)}
                      {control(cfg.wide ? 'Reducir' : 'Ampliar', cfg.wide ? Minimize2 : Maximize2, () => toggleWide(cfg.id))}
                      {control(cfg.visible ? 'Ocultar' : 'Mostrar', cfg.visible ? Eye : EyeOff, () => toggleVisible(cfg.id))}
                    </span>
                  ) : meta.targetView && onNavigateView && (
                    <button type="button" className="pub-link" onClick={() => onNavigateView(meta.targetView!)}>Abrir<span className="pub-sr"> {meta.title}</span></button>
                  )}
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
