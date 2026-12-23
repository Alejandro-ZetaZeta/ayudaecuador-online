import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ECUADOR_PROVINCES } from '../types/sitedeck';
import type {
  IntelligenceReportItem,
  PreviewCenter,
  ReportPlatform,
  ReportStatus,
} from '../types/sitedeck';
import {
  Actions, Button, Check, Choices, CopyButton, DataTable, Dialog, Empty, Facts, Fields, List, More, Notice, OutLink, Page, Row, Section,
  SelectField, Skeleton, Status, TextAreaField, TextField, Toolbar, type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface IntelligenceReportsSectionProps {
  /** La IA solo responde al equipo. */
  canUseAi: boolean;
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
  rss_oficial: 'Fuente oficial (RSS)',
};

const STATUS_LABELS: Record<ReportStatus, [string, Tone]> = {
  pending_review: ['Por revisar', 'warn'],
  verified_published: ['Verificado', 'success'],
  linked_to_center: ['Unido a un centro', 'info'],
  rejected: ['Descartado', 'neutral'],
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
  selectedCategory,
  selectedProvince,
  reports,
  onToggleCategory,
  onToggleProvince,
  onAddReport,
  onUpdateReport,
  onOpenPrivacy,
  canUseAi,
}: IntelligenceReportsSectionProps) {
  const [summary, setSummary] = useState<OntologyReportSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [activeTypeId, setActiveTypeId] = useState<string>('all');
  const [widgetOrder, setWidgetOrder] = useState<StudioWidgetId[]>(VALID_WIDGET_IDS);
  const [view, setView] = useState<'enlaces' | 'resumen'>('enlaces');

  // Self-managed AI planner state
  const [aiGoal, setAiGoal] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPlan, setAiPlan] = useState<AiReportPlan | null>(null);
  const [lndModalOpen, setLndModalOpen] = useState(false);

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

  const runAiPlanner = async (goalOverride?: string) => {
    const goalText = (goalOverride ?? aiGoal).trim();
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/v1/ontology/reports/ai-plan', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ goal: goalText }),
      });
      const d = await res.json();
      if (!res.ok) {
        setAiError(d.error || 'La IA no pudo preparar el resumen.');
        return;
      }
      const plan: AiReportPlan = d.plan;
      setAiPlan(plan);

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
        }
      }
    } catch {
      setAiError('No hay conexión con la IA.');
    } finally {
      setAiLoading(false);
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
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: report.title,
          summary: report.summary,
          sourceUrl: report.source_url,
          province: report.province,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setClassifyError(data.error || 'La IA no pudo revisar este enlace.');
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
      setClassifyError('No hay conexión con la IA.');
    } finally {
      setClassifyingId(null);
    }
  };

  const handleCreateReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportConsent) {
      setSubmitNote('Falta aceptar el uso de datos personales.');
      return;
    }
    if (newTitle.trim().length < 5 || newSummary.trim().length < 10) {
      setSubmitNote('Escribe un título y un poco más de detalle.');
      return;
    }
    const cleanUrl = newUrl.trim();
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
    setSubmitNote('Agregado. Ya está por revisar.');
    window.setTimeout(() => {
      setSubmitNote(null);
      setComposerOpen(false);
    }, 1200);
  };

  const totals = summary?.totals;
  const types = (summary?.by_type ?? []).filter((t) => activeTypeId === 'all' || t.id === activeTypeId);
  const relations = Object.entries(summary?.edge_by_relation ?? {});

  // El orden de las tablas lo puede proponer la IA (recommended_widgets).
  const blocks: Partial<Record<StudioWidgetId, ReactNode>> = summary ? {
    status_matrix: (
      <Section key="status" title="Por tipo">
        <DataTable
          label="Registros por tipo"
          rows={types}
          rowKey={(t) => t.id}
          columns={[
            { head: 'Tipo', cell: (t) => t.label },
            { head: 'Total', cell: (t) => t.total },
            { head: 'Situación', cell: (t) => t.states.filter((x) => x.count > 0).map((x) => `${x.label}: ${x.count}`).join(', ') || 'Sin registros' },
            { head: 'Vencidos', cell: (t) => (t.stale_count > 0 ? <Status tone="warn">{t.stale_count} (valen {t.default_ttl_hours} h)</Status> : 'Ninguno') },
          ]}
        />
      </Section>
    ),
    province_coverage: (
      <Section key="prov" title="Por provincia">
        <DataTable
          label="Registros por provincia"
          rows={filteredProvinces.slice(0, 24)}
          rowKey={(p) => p.province}
          columns={[
            {
              head: 'Provincia',
              cell: (p) => (
                <button type="button" className="pub-link" aria-pressed={selectedProvince === p.province} onClick={() => onToggleProvince(selectedProvince === p.province ? '' : p.province)}>
                  {p.province}{selectedProvince === p.province && ' (filtrada)'}
                </button>
              ),
            },
            { head: 'Centros', cell: (p) => p.verified_centers },
            { head: 'Registros', cell: (p) => p.intake_total },
            { head: 'Críticos', cell: (p) => (p.critical_items > 0 ? <Status tone="danger">{p.critical_items}</Status> : 0) },
            { head: 'Vencidos', cell: (p) => p.stale_items },
          ]}
        />
      </Section>
    ),
    dependency_risks: relations.length > 0 && (
      <More key="rel" summary="Relaciones entre registros">
        <Facts items={relations.map(([rel, n]) => [RELATION_LABELS[rel] || rel, n] as const)} />
      </More>
    ),
  } : {};

  return (
    <Page>
      <Choices
        label="Qué quieres ver"
        options={[{ id: 'enlaces', label: `Publicaciones (${reports.length})` }, { id: 'resumen', label: 'Resumen por tipo y provincia' }]}
        value={view}
        onChange={setView}
      />

      {view === 'enlaces' && (
        <Section
          hint="Enlaces de redes y noticias que alguien trajo. Una persona los revisa antes de publicarlos."
          actions={<Button onClick={() => setComposerOpen(true)}>Agregar enlace</Button>}
        >
          {reports.length > 0 && (
            <Toolbar>
              <SelectField label="De dónde viene" value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value as 'all' | ReportPlatform)}>
                <option value="all">Todas</option>
                {(Object.keys(PLATFORM_LABELS) as ReportPlatform[]).map((k) => <option key={k} value={k}>{PLATFORM_LABELS[k]}</option>)}
              </SelectField>
              <SelectField label="Estado" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}>
                <option value="all">Todos</option>
                {(Object.keys(STATUS_LABELS) as ReportStatus[]).map((k) => <option key={k} value={k}>{STATUS_LABELS[k][0]}</option>)}
              </SelectField>
            </Toolbar>
          )}
          {classifyError && <Notice tone="danger" title={classifyError} live="alert" />}
          {filteredReports.length === 0 ? (
            <Empty title={reports.length ? 'Ninguna publicación coincide con los filtros' : 'Todavía no hay publicaciones'} />
          ) : (
            <List label="Publicaciones">
              {filteredReports.map((rep) => {
                const [label, tone] = STATUS_LABELS[rep.status];
                return (
                  <Row key={rep.id} title={rep.title} meta={`${PLATFORM_LABELS[rep.platform]} · ${rep.province} · ${rep.reported_at}`} aside={<Status tone={tone}>{label}</Status>}>
                    <p className="pub-prose">{rep.summary}</p>
                    {rep.ai_result && (
                      <Facts
                        items={[
                          ['Opinión de la IA', `${rep.ai_result.topic_category}, urgencia ${rep.ai_result.urgency}. ${rep.ai_result.rss_source_assessment}`],
                          ['Enlace', rep.ai_result.url_valid ? 'Parece seguro' : rep.ai_result.url_reason],
                          ['Antes de publicar', rep.ai_result.moderation_checklist.join('. ')],
                        ]}
                      />
                    )}
                    <Actions>
                      {rep.status === 'pending_review' && <Button onClick={() => onUpdateReport(rep.id, { status: 'verified_published' })}>Ya lo verifiqué</Button>}
                      {canUseAi && <Button variant="quiet" busy={classifyingId === rep.id} onClick={() => classifyingId !== rep.id && handleClassifyReport(rep)}>{classifyingId === rep.id ? 'Revisando…' : 'Pedir opinión a la IA'}</Button>}
                      <OutLink href={rep.source_url}>Abrir {rep.handle}</OutLink>
                    </Actions>
                  </Row>
                );
              })}
            </List>
          )}
        </Section>
      )}

      {view === 'resumen' && (
        <>
          {!summary ? (loadingSummary ? <Skeleton /> : <Empty title="No pudimos cargar el resumen" action={<Button variant="quiet" onClick={loadSummary}>Volver a intentar</Button>} />) : (
            <>
              <Section
                hint={`${totals!.intake_items} registros y ${totals!.verified_centers} centros. ${totals!.critical_items} en estado crítico, ${totals!.stale_items} vencidos.`}
                actions={<Button variant="quiet" compact busy={loadingSummary} onClick={() => !loadingSummary && loadSummary()}>Actualizar</Button>}
              >
                <Toolbar>
                  <SelectField label="Tipo" value={activeTypeId} onChange={(e) => setActiveTypeId(e.target.value)}>
                    <option value="all">Todos</option>
                    {summary.by_type.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.total})</option>)}
                  </SelectField>
                  {(selectedCategory || selectedProvince || activeTypeId !== 'all') && (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setActiveTypeId('all');
                        if (selectedCategory) onToggleCategory('');
                        if (selectedProvince) onToggleProvince('');
                      }}
                    >
                      Quitar filtros
                    </Button>
                  )}
                </Toolbar>
              </Section>

              {widgetOrder.map((id) => blocks[id])}

              <Section title="Pedir un resumen a la IA">
                <form onSubmit={(e) => { e.preventDefault(); if (!aiLoading && aiGoal.trim()) void runAiPlanner(); }}>
                  <Toolbar>
                    <TextField label="Qué quieres saber" hint="Ejemplo: qué provincias tienen vías cerradas y albergues llenos" value={aiGoal} onChange={(e) => setAiGoal(e.target.value)} error={aiError ?? undefined} />
                    <Button type="submit" busy={aiLoading}>{aiLoading ? 'Preparando…' : 'Preguntar'}</Button>
                  </Toolbar>
                </form>
                <Actions>
                  {[['Lo más crítico', 'Priorizar riesgos críticos P1 y P2'], ['Provincias sin cobertura', 'Detectar brechas de cobertura por provincia'], ['Datos vencidos', 'Revisar registros vencidos fuera de TTL']].map(([label, goal]) => (
                    <button key={goal} type="button" className="pub-link" disabled={aiLoading} onClick={() => { setAiGoal(goal); void runAiPlanner(goal); }}>{label}</button>
                  ))}
                </Actions>
                {aiPlan && (
                  <Notice tone="info" title={aiPlan.report_title} live="status">
                    <p>{aiPlan.executive_summary}</p>
                    {aiPlan.key_alerts.length > 0 && <p><strong>Atención:</strong> {aiPlan.key_alerts.join('. ')}</p>}
                    {aiPlan.next_actions.length > 0 && <p><strong>Qué hacer:</strong> {aiPlan.next_actions.join('. ')}</p>}
                    <p className="pub-hint">Lo escribió una IA. Compruébalo antes de usarlo.</p>
                  </Notice>
                )}
              </Section>

              <More summary="Exportar">
                <Actions>
                  <button type="button" className="pub-link" onClick={exportJsonSnapshot}>Descargar JSON</button>
                  {aiPlan?.lnd_summary_block && <button type="button" className="pub-link" onClick={() => setLndModalOpen(true)}>Ver bloque .lnd</button>}
                </Actions>
              </More>
            </>
          )}
        </>
      )}

      <Dialog open={composerOpen} onClose={() => setComposerOpen(false)} title="Agregar enlace" width="36rem">
        <form onSubmit={handleCreateReport}>
          <Fields>
            <TextField label="Enlace" type="url" required placeholder="https://" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
            <TextField label="Título" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            <TextAreaField label="Qué dice y dónde" rows={3} value={newSummary} onChange={(e) => setNewSummary(e.target.value)} />
            <SelectField label="Provincia" value={newProvince} onChange={(e) => setNewProvince(e.target.value)}>
              {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
            <div>
              <Check checked={reportConsent} onChange={(e) => setReportConsent(e.target.checked)} label="Acepto el tratamiento de estos datos para verificación humanitaria, según la LOPDP del Ecuador." />
              <button type="button" className="pub-link" onClick={onOpenPrivacy}>Leer la política de privacidad</button>
            </div>
            {submitNote && <p role="status" className="font-bold">{submitNote}</p>}
            <div><Button type="submit">Agregar</Button></div>
          </Fields>
        </form>
      </Dialog>

      <Dialog open={lndModalOpen} onClose={() => setLndModalOpen(false)} title="Bloque .lnd">
        <pre className="whitespace-pre-wrap">{aiPlan?.lnd_summary_block || ''}</pre>
        <div><CopyButton value={aiPlan?.lnd_summary_block || ''}>Copiar</CopyButton></div>
      </Dialog>
    </Page>
  );
}
