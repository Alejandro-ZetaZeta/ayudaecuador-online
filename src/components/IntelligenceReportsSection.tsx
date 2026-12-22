import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  IntelligenceReportItem,
  PreviewCenter,
  ReportPlatform,
  ReportStatus,
} from '../types/sitedeck';
import { ActionMenu, DetailModal, InfoTooltip } from './ui/CompositePrimitives';

interface IntelligenceReportsSectionProps {
  allCenters: PreviewCenter[];
  selectedCategory: string;
  selectedProvince: string;
  reports: IntelligenceReportItem[];
  onToggleCategory: (category: string) => void;
  onToggleProvince: (province: string) => void;
  onAddReport: (report: IntelligenceReportItem) => void;
  onUpdateReport: (id: string, patch: Partial<IntelligenceReportItem>) => void;
  onOpenPrivacy: () => void;
}

type StudioWidgetId =
  | 'kpi_strip'
  | 'status_matrix'
  | 'province_coverage'
  | 'freshness_health'
  | 'dependency_risks'
  | 'social_feed';

interface SummaryTypeRow {
  id: string;
  label: string;
  flow: string;
  default_severity: string;
  default_ttl_hours: number;
  is_builtin: boolean;
  total: number;
  stale_count: number;
  critical_count: number;
  states: Array<{ id: string; label: string; tone: string; count: number }>;
  provinces: Array<{ province: string; count: number }>;
}

interface SummaryProvinceRow {
  province: string;
  intake_total: number;
  verified_centers: number;
  critical_items: number;
  stale_items: number;
  linked_edges: number;
  by_type: Record<string, number>;
}

interface OntologyReportSummary {
  generated_at: string;
  totals: {
    entity_types: number;
    custom_types: number;
    intake_items: number;
    verified_centers: number;
    edges: number;
    stale_items: number;
    critical_items: number;
  };
  by_type: SummaryTypeRow[];
  provinces: SummaryProvinceRow[];
  edge_by_relation: Record<string, number>;
  ai_configured: boolean;
}

interface AiReportPlan {
  report_title: string;
  executive_summary: string;
  recommended_focus_type: string;
  recommended_focus_province: string;
  recommended_widgets: string[];
  key_alerts: string[];
  next_actions: string[];
  lnd_summary_block: string;
}

const VALID_WIDGET_IDS: StudioWidgetId[] = [
  'kpi_strip',
  'status_matrix',
  'province_coverage',
  'freshness_health',
  'dependency_risks',
  'social_feed',
];

const WIDGET_LABELS: Record<StudioWidgetId, string> = {
  kpi_strip: 'Indicadores clave',
  status_matrix: 'Estados por ontología',
  province_coverage: 'Cobertura territorial',
  freshness_health: 'Salud y vigencia TTL',
  dependency_risks: 'Grafo de dependencias',
  social_feed: 'Flujo redes / RSS',
};

const RELATION_LABELS: Record<string, string> = {
  conecta_a: 'Conecta a',
  abastece_a: 'Abastece a',
  afecta_a: 'Afecta a',
  depende_de: 'Depende de',
  ubicado_en: 'Ubicado en',
};

const PLATFORM_LABELS: Record<ReportPlatform, string> = {
  x_twitter: 'X / Twitter',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  telegram: 'Telegram',
  youtube: 'YouTube',
  rss_oficial: 'RSS Oficial',
};

const STATUS_LABELS: Record<ReportStatus, { label: string; tone: string }> = {
  pending_review: { label: 'En moderación', tone: 'text-amber-700 dark:text-amber-300 font-semibold' },
  verified_published: { label: 'Verificado', tone: 'text-emerald-700 dark:text-emerald-300 font-semibold' },
  linked_to_center: { label: 'Vinculado a centro', tone: 'text-sky-700 dark:text-sky-300 font-semibold' },
  rejected: { label: 'Descartado', tone: 'text-[var(--ink-muted)] font-medium' },
};

const TONE_BAR_CLASS: Record<string, string> = {
  critical: 'bg-rose-600',
  warning: 'bg-amber-500',
  normal: 'bg-[var(--accent)]',
  terminal: 'bg-[var(--ink-muted)]',
};

function detectClientPlatform(url: string): ReportPlatform {
  const lower = url.toLowerCase();
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'x_twitter';
  if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'facebook';
  if (lower.includes('tiktok.com')) return 'tiktok';
  if (lower.includes('instagram.com')) return 'instagram';
  if (lower.includes('t.me') || lower.includes('telegram.')) return 'telegram';
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  return 'rss_oficial';
}

export default function IntelligenceReportsSection({
  allCenters,
  selectedCategory,
  selectedProvince,
  reports,
  onToggleCategory,
  onToggleProvince,
  onAddReport,
  onUpdateReport,
  onOpenPrivacy,
}: IntelligenceReportsSectionProps) {
  const [summary, setSummary] = useState<OntologyReportSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [activeTypeId, setActiveTypeId] = useState<string>('all');
  const [widgetOrder, setWidgetOrder] = useState<StudioWidgetId[]>(VALID_WIDGET_IDS);
  const [hiddenWidgets, setHiddenWidgets] = useState<StudioWidgetId[]>([]);

  // Self-managed AI planner state
  const [aiGoal, setAiGoal] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPlan, setAiPlan] = useState<AiReportPlan | null>(null);
  const [aiMeta, setAiMeta] = useState<{ model: string; latency_ms: number } | null>(null);
  const [lndModalOpen, setLndModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Citizen / social / RSS report feed & modal composer
  const [platformFilter, setPlatformFilter] = useState<'all' | ReportPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [classifyingId, setClassifyingId] = useState<string | null>(null);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newProvince, setNewProvince] = useState('Manabí');
  const [newUrl, setNewUrl] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [reportConsent, setReportConsent] = useState(false);
  const [submitNote, setSubmitNote] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await fetch('/api/v1/ontology/reports/summary');
      if (res.ok) {
        const d: OntologyReportSummary = await res.json();
        setSummary(d);
      }
    } catch {
      /* keep prior snapshot if offline */
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const activeType = useMemo(() => {
    if (!summary || activeTypeId === 'all') return null;
    return summary.by_type.find((t) => t.id === activeTypeId) || null;
  }, [summary, activeTypeId]);

  const filteredProvinces = useMemo(() => {
    if (!summary) return [];
    const rows = [...summary.provinces];
    if (activeTypeId === 'all') return rows;
    return rows
      .map((p) => ({ ...p, focused_count: p.by_type[activeTypeId] || 0 }))
      .sort((a, b) => b.focused_count - a.focused_count || b.critical_items - a.critical_items);
  }, [summary, activeTypeId]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (selectedProvince && r.province !== selectedProvince) return false;
      if (platformFilter !== 'all' && r.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [reports, selectedProvince, platformFilter, statusFilter]);

  const moveWidget = (id: StudioWidgetId, delta: -1 | 1) => {
    setWidgetOrder((prev) => {
      const idx = prev.indexOf(id);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const toggleHideWidget = (id: StudioWidgetId) => {
    setHiddenWidgets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runAiPlanner = async (goalOverride?: string) => {
    const goalText = (goalOverride ?? aiGoal).trim();
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/v1/ontology/reports/ai-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: goalText }),
      });
      const d = await res.json();
      if (!res.ok) {
        setAiError(d.error || 'No se pudo generar el plan adaptativo con IA.');
        return;
      }
      const plan: AiReportPlan = d.plan;
      setAiPlan(plan);
      setAiMeta({ model: d.model || 'gemini-helium', latency_ms: d.latency_ms || 0 });

      // Apply AI-selected focus & widget ordering live
      if (
        plan.recommended_focus_type &&
        (plan.recommended_focus_type === 'all' ||
          summary?.by_type.some((t) => t.id === plan.recommended_focus_type))
      ) {
        setActiveTypeId(plan.recommended_focus_type);
      }
      if (typeof plan.recommended_focus_province === 'string') {
        onToggleProvince(plan.recommended_focus_province);
      }
      if (Array.isArray(plan.recommended_widgets) && plan.recommended_widgets.length > 0) {
        const picked = plan.recommended_widgets.filter((id): id is StudioWidgetId =>
          VALID_WIDGET_IDS.includes(id as StudioWidgetId)
        );
        const remainder = VALID_WIDGET_IDS.filter((id) => !picked.includes(id));
        if (picked.length > 0) {
          setWidgetOrder([...picked, ...remainder]);
          setHiddenWidgets([]);
        }
      }
    } catch {
      setAiError('Error de red al consultar el planificador IA del servidor.');
    } finally {
      setAiLoading(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      /* ignore */
    }
  };

  const exportJsonSnapshot = () => {
    if (!summary) return;
    const blob = new Blob([JSON.stringify({ summary, ai_plan: aiPlan }, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-ontologico-${activeTypeId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClassifyReport = async (report: IntelligenceReportItem) => {
    setClassifyingId(report.id);
    setClassifyError(null);
    try {
      const res = await fetch('/api/ai/classify-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: report.title,
          summary: report.summary,
          sourceUrl: report.source_url,
          province: report.province,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setClassifyError(data.error || 'No se pudo clasificar el reporte con Gemini.');
        return;
      }
      onUpdateReport(report.id, {
        ai_result: {
          recommended_media_tier: data.result.recommended_media_tier,
          detected_province: data.result.detected_province,
          topic_category: data.result.topic_category,
          urgency: data.result.urgency,
          rss_source_assessment: data.result.rss_source_assessment,
          moderation_checklist: data.result.moderation_checklist || [],
          url_valid: Boolean(data.url_guard?.valid),
          url_reason: data.url_guard?.reason || '',
          latency_ms: data.latency_ms || 0,
        },
      });
    } catch {
      setClassifyError('Error de red al consultar el clasificador IA.');
    } finally {
      setClassifyingId(null);
    }
  };

  const handleCreateReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportConsent) {
      setSubmitNote('Debes aceptar el consentimiento LOPDP antes de enviar.');
      return;
    }
    if (newTitle.trim().length < 5 || newSummary.trim().length < 10) {
      setSubmitNote('Ingresa un titular (mín. 5) y detalle (mín. 10 caracteres).');
      return;
    }
    const cleanUrl = newUrl.trim() || 'https://www.gestionderiesgos.gob.ec/feed/';
    const platform = detectClientPlatform(cleanUrl);
    let hostLabel = 'reporte.ciudadano';
    try {
      hostLabel = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      hostLabel = 'enlace.externo';
    }
    onAddReport({
      id: `rep-${Date.now()}`,
      title: newTitle.trim(),
      summary: newSummary.trim(),
      province: newProvince,
      canton: 'Por validar',
      source_url: cleanUrl,
      platform,
      handle: hostLabel,
      reported_at: 'Ahora mismo',
      status: 'pending_review',
      suggested_tier: 'provincial',
    });
    setNewTitle('');
    setNewUrl('');
    setNewSummary('');
    setReportConsent(false);
    setSubmitNote('Reporte enviado a moderación.');
    window.setTimeout(() => {
      setSubmitNote(null);
      setComposerOpen(false);
    }, 1200);
  };

  const centerNeedsCount = useMemo(
    () =>
      allCenters.reduce(
        (sum, c) => sum + c.needs.filter((n) => n.urgency !== 'cubierta').length,
        0
      ),
    [allCenters]
  );

  const visibleWidgetIds = widgetOrder.filter((id) => !hiddenWidgets.includes(id));

  const renderWidgetHeader = (id: StudioWidgetId, title: string, tooltip: string) => {
    const idx = widgetOrder.indexOf(id);
    return (
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <h4 className="text-sm font-semibold text-[var(--ink-primary)] truncate">{title}</h4>
          <InfoTooltip text={tooltip} align="left" />
        </div>
        <ActionMenu
          label={`Opciones de ${title}`}
          items={[
            {
              id: 'up',
              label: 'Mover arriba',
              icon: <ArrowUp className="w-3.5 h-3.5" />,
              disabled: idx <= 0,
              onSelect: () => moveWidget(id, -1),
            },
            {
              id: 'down',
              label: 'Mover abajo',
              icon: <ArrowDown className="w-3.5 h-3.5" />,
              disabled: idx >= widgetOrder.length - 1,
              onSelect: () => moveWidget(id, 1),
            },
            {
              id: 'hide',
              label: 'Ocultar panel',
              icon: <EyeOff className="w-3.5 h-3.5" />,
              onSelect: () => toggleHideWidget(id),
            },
          ]}
        />
      </div>
    );
  };

  const renderWidget = (id: StudioWidgetId) => {
    if (id === 'kpi_strip') {
      const totals = summary?.totals;
      return (
        <div
          key={id}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3"
        >
          {renderWidgetHeader(
            id,
            'Panorama multi-ontología en tiempo real',
            'Combina automáticamente todos los tipos operativos registrados (base y personalizados), centros oficiales verificados, relaciones del grafo y alertas de frescura.'
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Tipos activos</p>
              <p className="text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                {totals?.entity_types ?? '—'}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">
                {totals?.custom_types ?? 0} personalizados
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Centros oficiales</p>
              <p className="text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                {totals?.verified_centers ?? allCenters.length}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">{centerNeedsCount} insumos activos</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Registros en cola</p>
              <p className="text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                {totals?.intake_items ?? '—'}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">Sin PII / Fase 2</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">En estado crítico</p>
              <p className="text-2xl font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                {totals?.critical_items ?? '—'}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">Requieren atención</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Datos por vencer</p>
              <p className="text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                {totals?.stale_items ?? '—'}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">Fuera de TTL</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--ink-muted)]">Vínculos grafo</p>
              <p className="text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                {totals?.edges ?? '—'}
              </p>
              <p className="text-[10px] text-[var(--ink-secondary)]">Dependencias Fase 1</p>
            </div>
          </div>
        </div>
      );
    }

    if (id === 'status_matrix') {
      const typesToShow = activeType ? [activeType] : summary?.by_type || [];
      return (
        <div
          key={id}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3"
        >
          {renderWidgetHeader(
            id,
            activeType ? `Estados reales · ${activeType.label}` : 'Distribución por tipo ontológico y estado',
            'Cada tipo operativo muestra exclusivamente sus estados reales (ej. Habilitada/Cerrada en vías, Con cupos/Sin cupo en albergues). Cualquier tipo nuevo aparece aquí automáticamente.'
          )}
          {loadingSummary && !summary ? (
            <p className="text-xs text-[var(--ink-muted)] py-4">Cargando datos de ontología...</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {typesToShow.map((t) => {
                const maxBar = Math.max(1, ...t.states.map((s) => s.count));
                return (
                  <div
                    key={t.id}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTypeId(activeTypeId === t.id ? 'all' : t.id)}
                        className="text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)] hover:underline cursor-pointer text-left"
                      >
                        {t.label}
                      </button>
                      <span className="text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
                        {t.total} reg. · TTL {t.default_ttl_hours}h
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {t.states.map((st) => {
                        const pct = st.count === 0 ? 0 : Math.max(8, Math.round((st.count / maxBar) * 100));
                        return (
                          <div key={st.id} className="space-y-0.5 text-[11px]">
                            <div className="flex justify-between gap-2">
                              <span className="text-[var(--ink-secondary)]">{st.label}</span>
                              <span className="font-mono tabular-nums text-[var(--ink-primary)]">{st.count}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                              <div
                                style={{ width: `${pct}%` }}
                                className={`h-full rounded-full ${TONE_BAR_CLASS[st.tone] || 'bg-[var(--accent)]'}`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (id === 'province_coverage') {
      const maxProv = Math.max(
        1,
        ...filteredProvinces.map((p) => p.verified_centers + p.intake_total)
      );
      return (
        <div
          key={id}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3"
        >
          {renderWidgetHeader(
            id,
            'Cobertura territorial unificada (clic para filtrar mapa)',
            'Cruza centros oficiales verificados, reportes ciudadanos/curados, ítems críticos, vencidos y relaciones del grafo por provincia.'
          )}
          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {filteredProvinces.slice(0, 12).map((p) => {
              const active = selectedProvince === p.province;
              const pct = Math.max(8, Math.round(((p.verified_centers + p.intake_total) / maxProv) * 100));
              return (
                <button
                  key={p.province}
                  type="button"
                  onClick={() => onToggleProvince(active ? '' : p.province)}
                  className={`w-full text-left rounded-lg border p-2.5 transition-colors cursor-pointer space-y-1.5 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">{p.province}</span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                      {p.verified_centers} of. · {p.intake_total} cola
                      {p.critical_items > 0 && (
                        <span className="text-rose-700 dark:text-rose-300 font-semibold ml-1.5">
                          {p.critical_items} crít.
                        </span>
                      )}
                      {p.linked_edges > 0 && (
                        <span className="text-[var(--ink-muted)] ml-1.5">{p.linked_edges} vínc.</span>
                      )}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${p.critical_items > 0 ? 'bg-rose-600' : 'bg-[var(--accent)]'}`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (id === 'freshness_health') {
      const types = summary?.by_type || [];
      return (
        <div
          key={id}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3"
        >
          {renderWidgetHeader(
            id,
            'Vigencia y frescura por TTL',
            'Mide qué proporción de registros por tipo sigue confirmada dentro de su tiempo de vida operativo (TTL 6h vías/alertas, 12h necesidades, 48h centros).'
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {types.map((t) => {
              const fresh = Math.max(0, t.total - t.stale_count);
              const pct = t.total === 0 ? 100 : Math.round((fresh / t.total) * 100);
              return (
                <div
                  key={t.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--ink-primary)] truncate">{t.label}</span>
                    <Clock className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                  </div>
                  <p className="text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                    {pct}% al día
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                    {t.stale_count} por reconfirmar de {t.total} (TTL {t.default_ttl_hours}h)
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (id === 'dependency_risks') {
      const entries = Object.entries(summary?.edge_by_relation || {});
      return (
        <div
          key={id}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3"
        >
          {renderWidgetHeader(
            id,
            'Exposición en el grafo de dependencias',
            'Resumen de vínculos dirigidos que disparan alertas de impacto y doble confirmación P1 en la cola de curación.'
          )}
          {entries.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">Aún no hay relaciones registradas en el grafo.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {entries.map(([rel, count]) => (
                <div
                  key={rel}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <Network className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span className="truncate">{RELATION_LABELS[rel] || rel}</span>
                  </div>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--ink-primary)]">
                    {count}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // social_feed
    return (
      <div
        key={id}
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] overflow-hidden"
      >
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                Flujo de reportes sociales y RSS
              </h4>
              <InfoTooltip text="Permite aportar enlaces de redes o RSS y ejecutar triaje asistido con Gemini antes de que una persona apruebe." />
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              {filteredReports.length} reporte(s) con el filtro actual
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filtrar por plataforma"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as 'all' | ReportPlatform)}
              className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="all">Todas las fuentes</option>
              <option value="x_twitter">X / Twitter</option>
              <option value="facebook">Facebook</option>
              <option value="telegram">Telegram</option>
              <option value="rss_oficial">RSS Oficial</option>
            </select>
            <select
              aria-label="Filtrar por estado de moderación"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}
              className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="all">Todos los estados</option>
              <option value="pending_review">En moderación</option>
              <option value="verified_published">Verificados</option>
              <option value="linked_to_center">Vinculados</option>
            </select>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Aportar enlace
            </button>
          </div>
        </div>

        {classifyError && (
          <div className="m-4 p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            {classifyError}
          </div>
        )}

        <div className="divide-y divide-[var(--border-hairline)]">
          {filteredReports.length === 0 ? (
            <p className="p-5 text-xs text-[var(--ink-muted)]">
              No hay enlaces sociales o RSS bajo estos filtros.
            </p>
          ) : (
            filteredReports.slice(0, 6).map((rep) => {
              const st = STATUS_LABELS[rep.status];
              return (
                <div key={rep.id} className="p-4 space-y-2 hover:bg-[var(--surface-subtle)]/40">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--ink-muted)]">
                      <strong className="text-[var(--ink-primary)]">{PLATFORM_LABELS[rep.platform]}</strong> · {rep.handle} · {rep.province}
                    </span>
                    <span className={st.tone}>{st.label}</span>
                  </div>
                  <p className="text-sm font-medium text-[var(--ink-primary)]">{rep.title}</p>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{rep.summary}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={rep.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono text-[var(--accent)] hover:underline truncate max-w-xs"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{rep.source_url}</span>
                    </a>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleClassifyReport(rep)}
                        disabled={classifyingId === rep.id}
                        className="min-h-[32px] px-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                        {classifyingId === rep.id ? 'Analizando...' : 'Triaje IA'}
                      </button>
                      {rep.status === 'pending_review' && (
                        <button
                          type="button"
                          onClick={() => onUpdateReport(rep.id, { status: 'verified_published' })}
                          className="min-h-[32px] px-2.5 rounded-md bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                        >
                          Publicar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-5 pt-2">
      {/* Studio header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-1.5 text-xs text-[var(--accent)] font-medium">
            <span>Estudio dinámico multi-ontología · Autogestión IA (Gemini)</span>
            <InfoTooltip
              title="Adaptable a cualquier tipo de dato"
              text="Sustituye los reportes fijos de una sola categoría. Lee en vivo los 6 tipos base, cualquier tipo personalizado creado en Ontología y Atlas, centros oficiales y relaciones del grafo."
            />
          </div>
          <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Gestor dinámico de reportes e inteligencia operativa
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(selectedCategory || selectedProvince || activeTypeId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setActiveTypeId('all');
                if (selectedCategory) onToggleCategory('');
                if (selectedProvince) onToggleProvince('');
              }}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" /> Limpiar filtros
            </button>
          )}
          <button
            type="button"
            onClick={loadSummary}
            className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
          <ActionMenu
            label="Exportar o configurar estudio"
            trigger={
              <span className="inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> Exportar
              </span>
            }
            items={[
              {
                id: 'json',
                label: 'Descargar snapshot JSON',
                description: 'Todos los tipos, provincias y plan IA',
                icon: <Download className="w-3.5 h-3.5" />,
                onSelect: exportJsonSnapshot,
              },
              {
                id: 'lnd',
                label: 'Ver resumen .lnd',
                description: 'Bloque verificable generado por IA',
                icon: <Copy className="w-3.5 h-3.5" />,
                disabled: !aiPlan?.lnd_summary_block,
                onSelect: () => setLndModalOpen(true),
              },
              {
                id: 'reset',
                label: 'Restablecer paneles',
                description: 'Mostrar todos en orden base',
                icon: <Eye className="w-3.5 h-3.5" />,
                onSelect: () => {
                  setWidgetOrder(VALID_WIDGET_IDS);
                  setHiddenWidgets([]);
                },
              },
            ]}
          />
        </div>
      </div>

      {/* Dynamic Ontology Type Selector + AI Self-Management Bar */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTypeId('all')}
            className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              activeTypeId === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]'
            }`}
          >
            Todos los tipos ({summary?.totals.intake_items ?? 0})
          </button>
          {(summary?.by_type || []).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTypeId(t.id)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors tabular-nums ${
                activeTypeId === t.id
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)]'
              }`}
            >
              {t.label} ({t.total})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <input
            value={aiGoal}
            onChange={(e) => setAiGoal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runAiPlanner();
            }}
            placeholder='Autogestión IA: ej. "Prioriza vías cerradas y albergues saturados en Manabí"'
            className="flex-1 min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => runAiPlanner()}
            className="min-h-[42px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {aiLoading ? 'Organizando...' : 'Autogestionar con IA'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-[var(--ink-muted)]">Metas rápidas:</span>
          {[
            'Priorizar riesgos críticos P1 y P2',
            'Detectar brechas de cobertura por provincia',
            'Revisar registros vencidos fuera de TTL',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={aiLoading}
              onClick={() => {
                setAiGoal(preset);
                runAiPlanner(preset);
              }}
              className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--ink-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {aiError && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300">
            {aiError}
          </p>
        )}
      </div>

      {/* AI-Generated Executive Brief */}
      {aiPlan && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[var(--accent)]">
                Plan adaptativo generado · {aiMeta?.model} · {aiMeta?.latency_ms} ms
              </p>
              <h4 className="text-base font-semibold text-[var(--ink-primary)]">
                {aiPlan.report_title}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setLndModalOpen(true)}
              className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
            >
              Ver bloque .lnd
            </button>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
            {aiPlan.executive_summary}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-[var(--surface-panel)] border border-[var(--border-hairline)] p-3 space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Alertas clave
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[var(--ink-secondary)]">
                {aiPlan.key_alerts.map((al, i) => <li key={i}>{al}</li>)}
              </ul>
            </div>
            <div className="rounded-lg bg-[var(--surface-panel)] border border-[var(--border-hairline)] p-3 space-y-1.5">
              <p className="font-semibold text-[var(--ink-primary)]">Acciones humanas sugeridas</p>
              <ul className="list-disc pl-4 space-y-1 text-[var(--ink-secondary)]">
                {aiPlan.next_actions.map((act, i) => <li key={i}>{act}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Restore hidden widgets bar */}
      {hiddenWidgets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
          <span>Paneles ocultos:</span>
          {hiddenWidgets.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => toggleHideWidget(id)}
              className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-[var(--ink-primary)] inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3" /> {WIDGET_LABELS[id]}
            </button>
          ))}
        </div>
      )}

      {/* Dynamic Modular Widget Stack */}
      <div className="space-y-4">
        {visibleWidgetIds.map((wid) => renderWidget(wid))}
      </div>

      {/* Citizen Report Composer Modal */}
      <DetailModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title="Aportar enlace social o feed RSS"
        subtitle="Entra en cola de moderación humana antes de publicarse."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateReport} className="space-y-3">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Titular / necesidad (ej. Faltan kits en Jipijapa)"
            className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)]"
          />
          <select
            value={newProvince}
            onChange={(e) => setNewProvince(e.target.value)}
            className="w-full min-h-[40px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)]"
          >
            {['Manabí', 'Guayas', 'Pichincha', 'Cotopaxi', 'Esmeraldas', 'Azuay', 'Los Ríos', 'El Oro'].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <input
            type="url"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="https://x.com/... o https://.../feed.xml"
            className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-mono text-[var(--ink-primary)]"
          />
          <textarea
            rows={3}
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            placeholder="Describe insumos requeridos, sector y referencia."
            className="w-full p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-sm text-[var(--ink-primary)]"
          />
          <label className="flex items-start gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={reportConsent}
              onChange={(e) => setReportConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Acepto el tratamiento para verificación humanitaria bajo la{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="font-semibold text-[var(--accent)] underline cursor-pointer"
              >
                LOPDP del Ecuador
              </button>
              .
            </span>
          </label>
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" /> Enviar a moderación
          </button>
          {submitNote && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{submitNote}</p>}
        </form>
      </DetailModal>

      {/* AI-generated .lnd Modal */}
      <DetailModal
        open={lndModalOpen}
        onClose={() => setLndModalOpen(false)}
        title="Bloque LANDDY .lnd del plan IA"
        subtitle="Sin datos personales ni registros Fase 2"
        footer={
          aiPlan && (
            <button
              type="button"
              onClick={() => copyText('lnd', aiPlan.lnd_summary_block)}
              className="min-h-[38px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'lnd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'lnd' ? 'Copiado' : 'Copiar bloque .lnd'}
            </button>
          )
        }
      >
        <pre className="whitespace-pre-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-xs font-mono text-[var(--ink-primary)]">
          {aiPlan?.lnd_summary_block || ''}
        </pre>
      </DetailModal>
    </section>
  );
}
