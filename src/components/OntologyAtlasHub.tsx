import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CircleAlert, CircleCheck, Info, Plus } from 'lucide-react';
import {
  Button, Check, DataTable, Dialog, Empty, Facts, Fields, List, More, Notice, Page, Row, Section, SelectField, Skeleton, Status, Tabs, TextField, Toolbar,
} from './ui/admin';
import { SignIn } from './SignIn';
import { curatorAuthHeaders } from '../lib/curatorSession';

type OntologyFlow = 'centros' | 'necesidades' | 'vias_alertas';
type OntologySeverity =
  | 'P1_vida_rescate'
  | 'P2_puentes_vias'
  | 'P3_agua_salud'
  | 'P4_refugio'
  | 'P5_insumos';
type OntologyExtraField = 'none' | 'new_address' | 'alternate_route' | 'note';
type OntologyRelation = 'conecta_a' | 'abastece_a' | 'afecta_a' | 'depende_de' | 'ubicado_en';

interface OntologyStateDef {
  id: string;
  label: string;
  tone: 'normal' | 'warning' | 'critical' | 'terminal';
  is_terminal?: boolean;
}

interface OntologyActionDef {
  id: string;
  label: string;
  to_state: string;
  required_field?: OntologyExtraField;
  required_field_placeholder?: string;
  requires_double_confirm?: boolean;
  impact_check?: boolean;
  priority_order?: number;
}

interface OntologyEntityTypeDef {
  id: string;
  label: string;
  flow: OntologyFlow;
  default_ttl_hours: number;
  default_severity: OntologySeverity;
  initial_state: string;
  is_builtin: boolean;
  description: string;
  lifecycle_state?: 'idea' | 'candidate' | 'published' | 'retired';
  states: OntologyStateDef[];
  actions: OntologyActionDef[];
  updated_at: string;
}

interface OntologyEdge {
  id: string;
  from_code: string;
  to_code: string;
  relation: OntologyRelation;
  source: 'curador' | 'auto_regla' | 'atlas' | 'ontology_mcp';
  verified_by_human: boolean;
  data_verification?: 'verified' | 'weak' | 'rejected' | 'unchecked';
  match_rate?: number | null;
  note: string | null;
  created_at: string;
}

interface ImpactPreviewItem {
  code: string;
  title: string;
  category: string;
  province: string;
  city: string;
  current_state: string;
  relation: OntologyRelation;
  depth: number;
}

interface ImpactPreviewResult {
  item_code: string;
  target_state: string;
  severity: OntologySeverity;
  requires_double_confirm: boolean;
  confirm_reason: string | null;
  affected_items: ImpactPreviewItem[];
  recommended_field: OntologyExtraField;
  recommended_placeholder: string | null;
}

interface ConnectorsStatus {
  auto_ontology_mcp: {
    configured: boolean;
    has_token: boolean;
    endpoint_preview: string | null;
    mode: string;
    allowed_tools: string[];
  };
  atlas: {
    configured: boolean;
    has_api_key: boolean;
    endpoint_preview: string | null;
    mode: string;
    fase2_excluded: boolean;
  };
}

interface LiteIntakeItem {
  id: string;
  code: string;
  title: string;
  category: string;
  province: string;
  operational_status: string;
}

type HubTab = 'types' | 'graph' | 'atlas' | 'connectors';

const FLOW_LABELS: Record<OntologyFlow, string> = {
  centros: 'Centros operativos',
  necesidades: 'Necesidades urgentes',
  vias_alertas: 'Vías y alertas',
};

const SEVERITY_LABELS: Record<OntologySeverity, string> = {
  P1_vida_rescate: '1. Vida y rescate',
  P2_puentes_vias: '2. Puentes y vías',
  P3_agua_salud: '3. Agua y salud',
  P4_refugio: '4. Refugio',
  P5_insumos: '5. Insumos',
};

const RELATION_LABELS: Record<OntologyRelation, string> = {
  conecta_a: 'conecta con',
  abastece_a: 'abastece a',
  afecta_a: 'afecta a',
  depende_de: 'depende de',
  ubicado_en: 'está en',
};

const EXTRA_FIELD_LABELS: Record<OntologyExtraField, string> = {
  none: 'Ninguno',
  new_address: 'Nueva dirección',
  alternate_route: 'Ruta alterna',
  note: 'Nota',
};

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const DATA_CHECK: Record<NonNullable<OntologyEdge['data_verification']>, string> = {
  verified: 'Coinciden',
  weak: 'Coinciden poco',
  rejected: 'No coinciden',
  unchecked: 'Sin revisar',
};

const ATLAS_TYPES: Record<string, string> = {
  Centro: 'Centros', Necesidad: 'Necesidades', Via: 'Vías', Alerta: 'Alertas', Organizacion: 'Organizaciones', Territorio: 'Territorios',
};

function slugifyId(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
}

interface DraftActionRow {
  label: string;
  to_state: string;
  required_field: OntologyExtraField;
  requires_double_confirm: boolean;
  impact_check: boolean;
}

export function OntologyAtlasHub({ actorRole }: { actorRole: string }) {
  const [sessionRole, setSessionRole] = useState('public');
  const onSession = useCallback((session: { role: string }) => setSessionRole(session.role), []);
  const isAdmin = ['super_admin', 'coordinator'].includes(actorRole) || ['super_admin', 'coordinator'].includes(sessionRole);
  const canCurate = ['super_admin', 'coordinator', 'official_media', 'field_reporter'].includes(actorRole)
    || ['super_admin', 'coordinator', 'official_media', 'field_reporter'].includes(sessionRole);

  const [tab, setTab] = useState<HubTab>('types');
  const [editing, setEditing] = useState(false);
  const [atlasLoaded, setAtlasLoaded] = useState(false);
  const [types, setTypes] = useState<OntologyEntityTypeDef[]>([]);
  const [candidateTypes, setCandidateTypes] = useState<OntologyEntityTypeDef[] | null>(null);
  const [edges, setEdges] = useState<OntologyEdge[]>([]);
  const [relations, setRelations] = useState<OntologyRelation[]>([
    'conecta_a',
    'abastece_a',
    'afecta_a',
    'depende_de',
    'ubicado_en',
  ]);
  const [connectors, setConnectors] = useState<ConnectorsStatus | null>(null);
  const [intakeItems, setIntakeItems] = useState<LiteIntakeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create / edit custom type form
  const [typeId, setTypeId] = useState('');
  const [typeLabel, setTypeLabel] = useState('');
  const [typeFlow, setTypeFlow] = useState<OntologyFlow>('vias_alertas');
  const [typeTtl, setTypeTtl] = useState('6');
  const [typeSeverity, setTypeSeverity] = useState<OntologySeverity>('P2_puentes_vias');
  const [typeDesc, setTypeDesc] = useState('');
  const [statesText, setStatesText] = useState('operativo, danado, intransitable, en_evaluacion');
  const [draftActions, setDraftActions] = useState<DraftActionRow[]>([
    { label: 'Operativo', to_state: 'operativo', required_field: 'none', requires_double_confirm: false, impact_check: true },
    { label: 'Dañado', to_state: 'danado', required_field: 'note', requires_double_confirm: false, impact_check: true },
    { label: 'Intransitable', to_state: 'intransitable', required_field: 'alternate_route', requires_double_confirm: true, impact_check: true },
  ]);
  const [savingType, setSavingType] = useState(false);

  // Graph edge builder & impact preview
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeRelation, setEdgeRelation] = useState<OntologyRelation>('conecta_a');
  const [edgeNote, setEdgeNote] = useState('');
  const [previewItemId, setPreviewItemId] = useState('');
  const [previewTargetState, setPreviewTargetState] = useState('');
  const [previewResult, setPreviewResult] = useState<ImpactPreviewResult | null>(null);
  const [runningPreview, setRunningPreview] = useState(false);

  // External connectors (auto-ontology-mcp & Atlas)
  const [mcpTool, setMcpTool] = useState('search_terms');
  const [mcpQuery, setMcpQuery] = useState('via');
  const [mcpOutput, setMcpOutput] = useState<{
    source: string;
    note: string;
    result: unknown;
  } | null>(null);
  const [runningMcp, setRunningMcp] = useState(false);
  const [atlasOutput, setAtlasOutput] = useState<{
    ok: boolean;
    source: string;
    exported_nodes: number;
    exported_edges: number;
    note: string;
    upstream_status: number | null;
  } | null>(null);
  const [syncingAtlas, setSyncingAtlas] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [atlasType, setAtlasType] = useState('Centro');
  const [atlasObjects, setAtlasObjects] = useState<Array<{ code: string; title: string; province: string; city: string; status?: string }>>([]);
  const [atlasFilter, setAtlasFilter] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [schemaRes, intakeRes] = await Promise.all([
        fetch('/api/v1/ontology/schema'),
        fetch('/api/v1/intake'),
      ]);
      if (schemaRes.ok) {
        const s = await schemaRes.json();
        setTypes(s.types || []);
        setCandidateTypes(Array.isArray(s.candidate_types) ? s.candidate_types : null);
        setEdges(s.edges || []);
        if (Array.isArray(s.relations) && s.relations.length > 0) setRelations(s.relations);
        if (s.connectors) setConnectors(s.connectors);
      } else {
        setError('No se pudieron cargar los tipos.');
      }
      if (intakeRes.ok) {
        const d = await intakeRes.json();
        const lite: LiteIntakeItem[] = (d.items || []).map((it: LiteIntakeItem) => ({
          id: it.id,
          code: it.code,
          title: it.title,
          category: it.category,
          province: it.province,
          operational_status: it.operational_status,
        }));
        setIntakeItems(lite);
        if (!edgeFrom && lite[0]) setEdgeFrom(lite[0].code);
        if (!edgeTo && lite[1]) setEdgeTo(lite[1].code);
        if (!previewItemId && lite[0]) setPreviewItemId(lite[0].id);
      }
    } catch {
      setError('Sin conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  }, [edgeFrom, edgeTo, previewItemId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const parsedStatesPreview = useMemo(() => {
    return statesText
      .split(',')
      .map((raw) => raw.trim())
      .filter(Boolean)
      .map((label) => ({
        id: slugifyId(label),
        label: label.slice(0, 40),
      }))
      .filter((s) => s.id.length > 0);
  }, [statesText]);

  const previewItem = useMemo(
    () => intakeItems.find((i) => i.id === previewItemId) || null,
    [intakeItems, previewItemId]
  );
  const previewTypeDef = useMemo(
    () => types.find((t) => t.id === previewItem?.category) || types[0] || null,
    [types, previewItem]
  );

  useEffect(() => {
    if (previewTypeDef && previewTypeDef.states.length > 0) {
      const exists = previewTypeDef.states.some((s) => s.id === previewTargetState);
      if (!exists) setPreviewTargetState(previewTypeDef.states[previewTypeDef.states.length - 1].id);
    }
  }, [previewTypeDef, previewTargetState]);

  function loadTypeIntoForm(t: OntologyEntityTypeDef) {
    setTypeId(t.id);
    setTypeLabel(t.label);
    setTypeFlow(t.flow);
    setTypeTtl(String(t.default_ttl_hours));
    setTypeSeverity(t.default_severity);
    setTypeDesc(t.description);
    setStatesText(t.states.map((s) => s.id).join(', '));
    setDraftActions(
      t.actions.map((a) => ({
        label: a.label,
        to_state: a.to_state,
        required_field: a.required_field || 'none',
        requires_double_confirm: Boolean(a.requires_double_confirm),
        impact_check: Boolean(a.impact_check),
      }))
    );
  }

  async function handleSaveType(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!isAdmin) {
      setError('Solo un coordinador o administrador puede crear o cambiar tipos.');
      return;
    }
    const cleanId = slugifyId(typeId || typeLabel);
    if (!cleanId || parsedStatesPreview.length < 2) {
      setError('Escribe un nombre y al menos 2 estados separados por comas.');
      return;
    }

    const statesPayload = parsedStatesPreview.map((s, idx) => ({
      id: s.id,
      label: s.label.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
      tone:
        /cerrad|intransit|levantad|finaliz|sin_efecto|colaps/.test(s.id)
          ? 'terminal'
          : /crit|satur|escal|danad|emerg/.test(s.id)
            ? 'critical'
            : /parcial|evalua|pausa|casi|monit/.test(s.id)
              ? 'warning'
              : idx === 0
                ? 'normal'
                : 'warning',
      is_terminal: /levantad|finaliz|sin_efecto/.test(s.id),
    }));

    const actionsPayload = draftActions
      .filter((a) => a.label.trim() && slugifyId(a.to_state))
      .map((a, idx) => ({
        id: slugifyId(a.label) || `act_${idx}`,
        label: a.label.trim(),
        to_state: slugifyId(a.to_state),
        required_field: a.required_field,
        requires_double_confirm: a.requires_double_confirm,
        impact_check: a.impact_check,
      }));

    setSavingType(true);
    try {
      const res = await fetch('/api/v1/ontology/types', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: cleanId,
          label: typeLabel.trim() || cleanId,
          flow: typeFlow,
          default_ttl_hours: Number(typeTtl) || 24,
          default_severity: typeSeverity,
          initial_state: statesPayload[0].id,
          description: typeDesc.trim(),
          states: statesPayload,
          actions: actionsPayload,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo guardar el tipo operativo.');
        return;
      }
      setTypes(d.types || []);
      setCandidateTypes(Array.isArray(d.candidate_types) ? d.candidate_types : null);
      setFeedback(`«${d.type?.label}» guardado. Publícalo para que lo use el equipo.`);
      setEditing(false);
    } catch {
      setError('Error de red al guardar el tipo operativo.');
    } finally {
      setSavingType(false);
    }
  }

  async function handleAddEdge(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/ontology/edges', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          from_code: edgeFrom,
          to_code: edgeTo,
          relation: edgeRelation,
          note: edgeNote.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo crear el vínculo.');
        return;
      }
      setEdges(d.edges || []);
      setEdgeNote('');
      setFeedback(`Conexión guardada: ${edgeFrom} ${RELATION_LABELS[edgeRelation]} ${edgeTo}.`);
    } catch {
      setError('Error de red al crear el vínculo.');
    }
  }

  async function handleVerifyEdge(edgeId: string) {
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ontology/edges/${encodeURIComponent(edgeId)}/verify`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo confirmar la relación.');
        return;
      }
      setEdges(d.edges || []);
      setFeedback('Conexión confirmada.');
    } catch {
      setError('Error de red al confirmar la relación.');
    }
  }

  async function handleDeleteEdge(edgeId: string) {
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ontology/edges/${encodeURIComponent(edgeId)}`, {
        method: 'DELETE',
        headers: curatorAuthHeaders(),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo quitar la relación.');
        return;
      }
      setEdges(d.edges || []);
      setFeedback('Conexión quitada.');
    } catch {
      setError('Error de red al eliminar la relación.');
    }
  }

  async function handleRunImpactPreview() {
    if (!previewItemId || !previewTargetState) return;
    setRunningPreview(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/ontology/impact-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_id: previewItemId, target_state: previewTargetState }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo simular el impacto.');
        return;
      }
      setPreviewResult(d.impact_preview || null);
    } catch {
      setError('Error de red al simular impacto.');
    } finally {
      setRunningPreview(false);
    }
  }

  async function handleRunMcp(e: FormEvent) {
    e.preventDefault();
    setRunningMcp(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/ontology/mcp/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool: mcpTool,
          arguments: mcpTool === 'get_term' || mcpTool === 'fetch' ? { term: mcpQuery } : { query: mcpQuery },
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Error ejecutando consulta MCP.');
        return;
      }
      setMcpOutput({ source: d.source, note: d.note, result: d.result });
    } catch {
      setError('No se pudo contactar el proxy MCP.');
    } finally {
      setRunningMcp(false);
    }
  }

  async function handleSyncAtlas() {
    setSyncingAtlas(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/v1/ontology/atlas/sync', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok && !d.source) {
        setError(d.error || 'No se pudo sincronizar con Atlas.');
        return;
      }
      setAtlasOutput({
        ok: Boolean(d.ok),
        source: d.source || 'local_export',
        exported_nodes: d.exported_nodes ?? 0,
        exported_edges: d.exported_edges ?? 0,
        note: d.note || '',
        upstream_status: d.upstream_status ?? null,
      });
    } catch {
      setError('Error de red al sincronizar grafo con Atlas.');
    } finally {
      setSyncingAtlas(false);
    }
  }

  async function handlePublishCandidate() {
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/ontology/versions/publish', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudo publicar la versión candidata.');
        return;
      }
      setTypes(d.types || []);
      setCandidateTypes(null);
      setFeedback(d.idempotent ? 'La versión publicada ya coincidía; no se sobrescribió.' : `Versión ${d.version} publicada.`);
    } catch {
      setError('Error de red al publicar la ontología.');
    } finally {
      setPublishing(false);
    }
  }

  async function loadAtlasObjects() {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (atlasFilter.trim()) params.set('q', atlasFilter.trim());
      params.set('limit', '200');
      const res = await fetch(`/api/v1/atlas/objects/${encodeURIComponent(atlasType)}?${params.toString()}`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'No se pudieron cargar objetos Atlas.');
        return;
      }
      setAtlasObjects(d.objects || []);
      setAtlasLoaded(true);
    } catch {
      setError('Sin conexión con el Atlas local.');
    }
  }

  const shownTypes = candidateTypes && candidateTypes.length > 0 ? candidateTypes : types;
  const patchAction = (idx: number, patch: Partial<DraftActionRow>) =>
    setDraftActions((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const nameOf = (code: string) => intakeItems.find((i) => i.code === code)?.title ?? code;
  const itemOptions = intakeItems.map((it) => <option key={it.id} value={it.code}>{it.code}: {it.title.slice(0, 48)}</option>);

  return (
    <Page>
      {sessionRole === 'public' && <SignIn onSessionChange={onSession} />}
      <Tabs
        label="Herramientas de tipos de datos"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'types', label: 'Tipos', count: types.length },
          { id: 'graph', label: 'Conexiones', count: edges.length },
          { id: 'atlas', label: 'Explorar datos' },
          { id: 'connectors', label: 'Servicios externos' },
        ]}
      />

      {error && <Notice tone="danger" icon={CircleAlert} title={error} live="alert" />}
      {feedback && <Notice tone="success" icon={CircleCheck} title={feedback} live="status" />}

      {loading ? (
        <Skeleton rows={4} />
      ) : tab === 'types' ? (
        <>
          <Section
            title="Tipos de registro"
            hint="Cada tipo define los estados y los botones que ve el equipo al atender un reporte."
            actions={isAdmin && !editing && <Button icon={Plus} onClick={() => setEditing(true)}>Crear tipo</Button>}
          >
            {candidateTypes && candidateTypes.length > 0 && (
              <Notice tone="info" icon={Info} title="Hay cambios sin publicar">
                <p>El equipo sigue usando la versión anterior hasta que los publiques.</p>
                {isAdmin && <div><Button busy={publishing} onClick={() => !publishing && void handlePublishCandidate()}>{publishing ? 'Publicando' : 'Publicar cambios'}</Button></div>}
              </Notice>
            )}
            {shownTypes.length === 0 ? <Empty title="No hay tipos cargados" action={<Button variant="quiet" onClick={() => void loadAll()}>Volver a cargar</Button>} /> : (
              <List label="Tipos de registro">
                {shownTypes.map((t) => (
                  <Row
                    key={t.id}
                    title={t.label}
                    meta={t.description}
                    aside={t.lifecycle_state === 'candidate' ? <Status tone="warn">Sin publicar</Status> : !t.is_builtin && <Status>Propio</Status>}
                  >
                    <Facts
                      items={[
                        ['Se usa en', FLOW_LABELS[t.flow]],
                        ['Prioridad', SEVERITY_LABELS[t.default_severity]],
                        ['El dato vale', `${t.default_ttl_hours} horas`],
                        ['Estados', t.states.map((s) => s.label).join(', ')],
                        ['Código', <code key="c">{t.id}</code>],
                      ]}
                    />
                    <DataTable
                      label={`Botones de ${t.label}`}
                      rows={t.actions}
                      rowKey={(a) => a.id}
                      columns={[
                        { head: 'Botón', cell: (a) => a.label },
                        { head: 'Pasa a', cell: (a) => t.states.find((s) => s.id === a.to_state)?.label ?? a.to_state },
                        { head: 'Antes de guardar', cell: (a) => (a.requires_double_confirm ? 'Pide confirmar dos veces' : a.impact_check ? 'Muestra a quién afecta' : 'Nada más') },
                      ]}
                    />
                    {isAdmin && <div><Button variant="quiet" onClick={() => { loadTypeIntoForm(t); setEditing(true); }}>Editar</Button></div>}
                  </Row>
                ))}
              </List>
            )}
            {!isAdmin && <p className="pub-soft">Solo un coordinador o administrador puede crear o cambiar tipos.</p>}
          </Section>

          {isAdmin && (
            <Dialog open={editing} onClose={() => setEditing(false)} title={types.some((t) => t.id === typeId) ? 'Editar tipo' : 'Crear tipo'} side width="40rem">
              <form onSubmit={handleSaveType}>
                <Fields two>
                  <TextField
                    label="Nombre"
                    required
                    value={typeLabel}
                    onChange={(e) => {
                      setTypeLabel(e.target.value);
                      if (!typeId || typeId === slugifyId(typeLabel)) setTypeId(slugifyId(e.target.value));
                    }}
                  />
                  <TextField label="Código" hint="Se llena solo." required value={typeId} onChange={(e) => setTypeId(slugifyId(e.target.value))} />
                  <SelectField label="Se usa en" value={typeFlow} onChange={(e) => setTypeFlow(e.target.value as OntologyFlow)}>
                    {Object.entries(FLOW_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </SelectField>
                  <SelectField label="Prioridad" value={typeSeverity} onChange={(e) => setTypeSeverity(e.target.value as OntologySeverity)}>
                    {Object.entries(SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </SelectField>
                  <TextField label="Cuántas horas vale el dato" type="number" min={1} max={168} value={typeTtl} onChange={(e) => setTypeTtl(e.target.value)} />
                  <TextField label="Cuándo usarlo" value={typeDesc} onChange={(e) => setTypeDesc(e.target.value)} />
                  <div className="adm-wide">
                    <TextField label="Estados" hint="Sepáralos con comas. El primero es el inicial." value={statesText} onChange={(e) => setStatesText(e.target.value)} />
                  </div>
                  <div className="adm-wide adm-fields">
                    <h3 className="pub-h3">Botones</h3>
                    {draftActions.map((row, idx) => (
                      <fieldset key={idx} className="adm-fields" style={{ borderTop: '1px solid var(--pub-line)', paddingTop: 'var(--pub-s3)' }}>
                        <legend className="pub-sr">Botón {idx + 1}</legend>
                        <Fields two>
                          <TextField label="Texto del botón" value={row.label} onChange={(e) => patchAction(idx, { label: e.target.value })} />
                          <SelectField label="Pasa a" value={row.to_state} onChange={(e) => patchAction(idx, { to_state: e.target.value })}>
                            {!parsedStatesPreview.some((s) => s.id === row.to_state) && <option value={row.to_state}>{row.to_state || 'Elige un estado'}</option>}
                            {parsedStatesPreview.map((s) => <option key={s.id} value={s.id}>{s.label.replace(/_/g, ' ')}</option>)}
                          </SelectField>
                          <SelectField label="Dato que pide" value={row.required_field} onChange={(e) => patchAction(idx, { required_field: e.target.value as OntologyExtraField })}>
                            {Object.entries(EXTRA_FIELD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </SelectField>
                        </Fields>
                        <Check label="Mostrar a quién afecta" checked={row.impact_check} onChange={(e) => patchAction(idx, { impact_check: e.target.checked })} />
                        <Check label="Pedir confirmación dos veces" checked={row.requires_double_confirm} onChange={(e) => patchAction(idx, { requires_double_confirm: e.target.checked })} />
                        {draftActions.length > 1 && <div><Button variant="quiet" compact onClick={() => setDraftActions((prev) => prev.filter((_, i) => i !== idx))}>Quitar este botón</Button></div>}
                      </fieldset>
                    ))}
                    <div>
                      <Button
                        variant="quiet"
                        icon={Plus}
                        onClick={() => setDraftActions((prev) => [...prev, { label: '', to_state: parsedStatesPreview[0]?.id || '', required_field: 'none', requires_double_confirm: false, impact_check: false }])}
                      >
                        Agregar botón
                      </Button>
                    </div>
                  </div>
                  <div className="adm-wide adm-fields">
                    {error && <Notice tone="danger" icon={CircleAlert} title={error} live="alert" />}
                    <p className="pub-soft">Se guarda sin publicar. Después puedes publicarlo para todo el equipo.</p>
                    <div><Button type="submit" busy={savingType}>{savingType ? 'Guardando' : 'Guardar sin publicar'}</Button></div>
                  </div>
                </Fields>
              </form>
            </Dialog>
          )}
        </>
      ) : tab === 'graph' ? (
        <>
          <Section title="Conexiones entre registros" hint="Dicen qué depende de qué. Por ejemplo, un albergue que depende de una vía.">
            {edges.length === 0 ? <Empty title="Aún no hay conexiones" /> : (
              <List label="Conexiones">
                {edges.map((ed) => (
                  <Row
                    key={ed.id}
                    title={`${nameOf(ed.from_code)} ${RELATION_LABELS[ed.relation]} ${nameOf(ed.to_code)}`}
                    meta={ed.note}
                    aside={<Status tone={ed.verified_by_human ? 'success' : 'warn'}>{ed.verified_by_human ? 'Confirmada' : 'Sugerida'}</Status>}
                    actions={canCurate && (
                      <>
                        {!ed.verified_by_human && ed.data_verification !== 'rejected' && <Button variant="quiet" compact onClick={() => void handleVerifyEdge(ed.id)}>Confirmar</Button>}
                        <Button variant="quiet" compact onClick={() => { if (window.confirm(`¿Quitar la conexión ${ed.from_code} ${RELATION_LABELS[ed.relation]} ${ed.to_code}?`)) void handleDeleteEdge(ed.id); }}>Quitar</Button>
                      </>
                    )}
                  >
                    <Facts items={[['Códigos', `${ed.from_code}, ${ed.to_code}`], ed.data_verification && ['Revisión de los datos', `${DATA_CHECK[ed.data_verification]}${typeof ed.match_rate === 'number' ? ` (${Math.round(ed.match_rate * 100)} % de coincidencia)` : ''}`]]} />
                  </Row>
                ))}
              </List>
            )}
          </Section>

          <Section title="¿A quién afecta un cambio?" hint="Compruébalo antes de cambiar un estado. No guarda nada.">
            <Fields two>
              <SelectField label="Registro" value={previewItemId} onChange={(e) => { setPreviewItemId(e.target.value); setPreviewResult(null); }}>
                {intakeItems.map((it) => <option key={it.id} value={it.id}>{it.code}: {it.title.slice(0, 40)}</option>)}
              </SelectField>
              <SelectField label="Pasaría a" value={previewTargetState} onChange={(e) => setPreviewTargetState(e.target.value)}>
                {(previewTypeDef?.states || []).map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
              </SelectField>
              <div className="adm-wide"><Button busy={runningPreview} onClick={() => !runningPreview && void handleRunImpactPreview()}>{runningPreview ? 'Calculando' : 'Ver a quién afecta'}</Button></div>
            </Fields>
            {previewResult && (
              <div className="adm-fields" role="status">
                <Status tone={previewResult.requires_double_confirm ? 'warn' : 'info'}>
                  {previewResult.requires_double_confirm ? 'Hay que confirmarlo dos veces' : 'Impacto moderado'}
                </Status>
                {previewResult.confirm_reason && <p>{previewResult.confirm_reason}</p>}
                {previewResult.affected_items.length === 0 ? <p>No afecta a ningún otro registro.</p> : (
                  <List label="Registros afectados">
                    {previewResult.affected_items.map((af) => <Row key={af.code} title={af.title} meta={`${af.code}. ${af.city}, ${af.province}`} aside={RELATION_LABELS[af.relation]} />)}
                  </List>
                )}
              </div>
            )}
          </Section>

          {canCurate && (
            <More summary="Agregar una conexión">
              <form onSubmit={handleAddEdge}>
                <Fields two>
                  <SelectField label="Desde" value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)}>{itemOptions}</SelectField>
                  <SelectField label="Relación" value={edgeRelation} onChange={(e) => setEdgeRelation(e.target.value as OntologyRelation)}>
                    {relations.map((rel) => <option key={rel} value={rel}>{RELATION_LABELS[rel]}</option>)}
                  </SelectField>
                  <SelectField label="Hasta" value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)}>{itemOptions}</SelectField>
                  <TextField label="Nota (opcional)" value={edgeNote} onChange={(e) => setEdgeNote(e.target.value)} />
                  <div className="adm-wide"><Button type="submit">Guardar conexión</Button></div>
                </Fields>
              </form>
            </More>
          )}
        </>
      ) : tab === 'atlas' ? (
        <Section title="Datos aprobados" hint="Lo que ven los sistemas conectados a través de Atlas, el catálogo de datos.">
          <form onSubmit={(e) => { e.preventDefault(); void loadAtlasObjects(); }}>
            <Toolbar>
              <SelectField label="Tipo" value={atlasType} onChange={(e) => setAtlasType(e.target.value)}>
                {Object.entries(ATLAS_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </SelectField>
              <TextField label="Buscar" type="search" value={atlasFilter} onChange={(e) => setAtlasFilter(e.target.value)} />
              <Button type="submit">Ver datos</Button>
            </Toolbar>
          </form>
          {atlasObjects.length > 0 ? (
            <DataTable
              label="Datos aprobados"
              rows={atlasObjects}
              rowKey={(o) => o.code}
              columns={[
                { head: 'Nombre', cell: (o) => <strong>{o.title}</strong> },
                { head: 'Lugar', cell: (o) => [o.city, o.province].filter(Boolean).join(', ') },
                { head: 'Estado', cell: (o) => o.status || 'Publicado' },
                { head: 'Código', cell: (o) => <code>{o.code}</code> },
              ]}
            />
          ) : atlasLoaded && <Empty title="No hay datos con ese filtro" />}
        </Section>
      ) : (
        <>
          <Section
            title="Enviar a Atlas"
            hint="Copia los registros públicos y sus conexiones al catálogo. Nunca incluye personas ni mascotas perdidas, teléfonos ni volantes."
          >
            <Facts
              items={[
                ['Estado', connectors?.atlas.configured ? 'Conectado a un servidor externo' : 'Se guarda en este servidor'],
                ['Dirección', connectors?.atlas.endpoint_preview],
              ]}
            />
            {canCurate ? (
              <div><Button busy={syncingAtlas} onClick={() => !syncingAtlas && void handleSyncAtlas()}>{syncingAtlas ? 'Enviando' : 'Enviar ahora'}</Button></div>
            ) : <p className="pub-soft">Para enviar, entra con tu cuenta arriba.</p>}
            {atlasOutput && (
              <Notice tone={atlasOutput.ok ? 'success' : 'warn'} icon={atlasOutput.ok ? CircleCheck : CircleAlert} title={`${atlasOutput.exported_nodes} registros y ${atlasOutput.exported_edges} conexiones`} live="status">
                <p>{atlasOutput.note}{atlasOutput.upstream_status ? ` (HTTP ${atlasOutput.upstream_status})` : ''}</p>
              </Notice>
            )}
          </Section>
          <Section title="Consultar definiciones (MCP)" hint="Pregunta qué significa un término a través de auto-ontology-mcp. Solo lee, no cambia nada.">
            <Facts
              items={[
                ['Estado', connectors?.auto_ontology_mcp.configured ? 'Conectado a un servidor externo' : 'Responde este servidor'],
                ['Dirección', connectors?.auto_ontology_mcp.endpoint_preview],
              ]}
            />
            <form onSubmit={handleRunMcp}>
              <Toolbar>
                <TextField label="Término" value={mcpQuery} onChange={(e) => setMcpQuery(e.target.value)} />
                <SelectField label="Herramienta" value={mcpTool} onChange={(e) => setMcpTool(e.target.value)}>
                  {(connectors?.auto_ontology_mcp.allowed_tools || ['check_readiness', 'search_terms', 'get_term', 'get_term_sql_attributes', 'describe_table', 'ask_question', 'fetch']).map((tool) => <option key={tool} value={tool}>{tool}</option>)}
                </SelectField>
                <Button type="submit" variant="quiet" busy={runningMcp}>{runningMcp ? 'Consultando' : 'Consultar'}</Button>
              </Toolbar>
            </form>
            {mcpOutput && (
              <div className="adm-fields" role="status">
                <p>{mcpOutput.note}</p>
                <pre className={PRE} style={{ maxHeight: '24rem' }}>{JSON.stringify(mcpOutput.result, null, 2)}</pre>
              </div>
            )}
          </Section>
          {!connectors?.atlas.configured && !connectors?.auto_ontology_mcp.configured && (
            <More summary="Cómo conectar servidores externos">
              <p>Define <code>ATLAS_API_URL</code> y <code>AUTO_ONTOLOGY_MCP_URL</code> en la configuración del servidor.</p>
            </More>
          )}
        </>
      )}
    </Page>
  );
}
