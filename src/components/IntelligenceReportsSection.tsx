import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ECUADOR_PROVINCES } from '../types/sitedeck';
import {
  Actions, Button, Check, Choices, CopyButton, DataTable, Dialog, Empty, Facts, Fields, List, More, Notice, OutLink, Page, Row, Section,
  SelectField, Skeleton, Status, TextAreaField, TextField, Toolbar, type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface IntelligenceReportsSectionProps {
  /** La IA solo responde al equipo. */
  canUseAi: boolean;
  selectedCategory: string;
  selectedProvince: string;
  onToggleCategory: (category: string) => void;
  onToggleProvince: (province: string) => void;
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

export default function IntelligenceReportsSection({
  selectedCategory,
  selectedProvince,
  onToggleCategory,
  onToggleProvince,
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

  const [newTitle, setNewTitle] = useState('');
  const [newProvince, setNewProvince] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [sending, setSending] = useState(false);
  const [submitNote, setSubmitNote] = useState<{ ok: boolean; text: string } | null>(null);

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

  const handleCreateReport = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setSubmitNote(null);
    try {
      const res = await fetch('/api/v1/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_url: newUrl.trim(), raw_input: `${newTitle.trim()}\n${newSummary.trim()}`, province: newProvince }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitNote({ ok: false, text: data.error || 'No pudimos enviarlo. Vuelve a intentarlo.' });
        return;
      }
      setNewTitle('');
      setNewUrl('');
      setNewSummary('');
      setSubmitNote({ ok: true, text: data.deduplicated ? 'Alguien ya nos lo había enviado. Gracias.' : 'Recibido. Una persona del equipo lo revisará antes de publicarlo.' });
    } catch {
      setSubmitNote({ ok: false, text: 'No hay conexión. Lo que escribiste sigue aquí: vuelve a intentarlo.' });
    } finally {
      setSending(false);
    }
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
        options={[{ id: 'enlaces', label: 'Enviar un enlace' }, { id: 'resumen', label: 'Resumen por tipo y provincia' }]}
        value={view}
        onChange={setView}
      />

      {view === 'enlaces' && (
        <Section title="Enviar un enlace" hint="Una noticia o publicación de redes sobre la emergencia. Una persona del equipo la revisa antes de publicarla.">
          {submitNote && <Notice tone={submitNote.ok ? 'success' : 'danger'} title={submitNote.text} live={submitNote.ok ? 'status' : 'alert'} />}
          <form onSubmit={(e) => void handleCreateReport(e)}>
            <Fields>
              <TextField label="Enlace" type="url" required placeholder="https://" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
              <TextField label="Título" required minLength={5} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
              <TextAreaField label="Qué dice y dónde" hint="No escribas nombres ni teléfonos de personas." required minLength={10} rows={3} value={newSummary} onChange={(e) => setNewSummary(e.target.value)} />
              <SelectField label="Provincia" required value={newProvince} onChange={(e) => setNewProvince(e.target.value)}>
                <option value="">Elige una</option>
                {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
              </SelectField>
              <div><Button type="submit" busy={sending}>{sending ? 'Enviando…' : 'Enviar'}</Button></div>
            </Fields>
          </form>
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

              {canUseAi && <Section title="Pedir un resumen a la IA">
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
              </Section>}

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

      <Dialog open={lndModalOpen} onClose={() => setLndModalOpen(false)} title="Bloque .lnd">
        <pre className="whitespace-pre-wrap">{aiPlan?.lnd_summary_block || ''}</pre>
        <div><CopyButton value={aiPlan?.lnd_summary_block || ''}>Copiar</CopyButton></div>
      </Dialog>
    </Page>
  );
}
