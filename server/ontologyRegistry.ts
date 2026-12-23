import crypto from 'node:crypto';
import { loadPersisted, savePersisted } from './persistence.ts';
import { compactTerm, normalizeTerm, termsEqual, termsMatch } from './naming.ts';

export type OntologyFlow = 'centros' | 'necesidades' | 'vias_alertas';
export type OntologySeverity =
  | 'P1_vida_rescate'
  | 'P2_puentes_vias'
  | 'P3_agua_salud'
  | 'P4_refugio'
  | 'P5_insumos';

export type OntologyStateTone = 'normal' | 'warning' | 'critical' | 'terminal';
export type OntologyExtraField = 'none' | 'new_address' | 'alternate_route' | 'note';
export type OntologyRelation =
  | 'conecta_a'
  | 'abastece_a'
  | 'afecta_a'
  | 'depende_de'
  | 'ubicado_en';

export type OntologyLifecycleState = 'idea' | 'candidate' | 'published' | 'retired';
export type DataVerificationStatus = 'verified' | 'weak' | 'rejected' | 'unchecked';

export interface OntologyStateDef {
  id: string;
  label: string;
  tone: OntologyStateTone;
  is_terminal?: boolean;
}

export interface OntologyActionDef {
  id: string;
  label: string;
  to_state: string;
  allowed_from?: string[]; // empty or omitted = allowed from any non-terminal state
  required_field?: OntologyExtraField;
  required_field_placeholder?: string;
  requires_double_confirm?: boolean;
  impact_check?: boolean;
  priority_order?: number;
}

export interface OntologyEntityTypeDef {
  id: string;
  label: string;
  flow: OntologyFlow;
  default_ttl_hours: number;
  default_severity: OntologySeverity;
  initial_state: string;
  is_builtin: boolean;
  description: string;
  aliases: string[];
  evidence_refs: string[];
  lifecycle_state: OntologyLifecycleState;
  states: OntologyStateDef[];
  actions: OntologyActionDef[];
  updated_at: string;
}

export interface OntologyEdge {
  id: string;
  from_code: string;
  to_code: string;
  relation: OntologyRelation;
  source: 'curador' | 'auto_regla' | 'atlas' | 'ontology_mcp';
  verified_by_human: boolean;
  data_verification: DataVerificationStatus;
  match_rate: number | null;
  note: string | null;
  created_at: string;
}

export interface OntologyVersionRecord {
  version: number;
  published_at: string;
  content_hash: string;
  types: OntologyEntityTypeDef[];
}

export interface OntologyCandidateRecord {
  created_at: string;
  parent_version: number;
  content_hash: string;
  types: OntologyEntityTypeDef[];
}

export interface ImpactPreviewItem {
  code: string;
  title: string;
  category: string;
  province: string;
  city: string;
  current_state: string;
  relation: OntologyRelation;
  depth: number;
}

export interface ImpactPreviewResult {
  item_code: string;
  target_state: string;
  severity: OntologySeverity;
  requires_double_confirm: boolean;
  confirm_reason: string | null;
  affected_items: ImpactPreviewItem[];
  recommended_field: OntologyExtraField;
  recommended_placeholder: string | null;
}

export const ALLOWED_RELATIONS: ReadonlySet<OntologyRelation> = new Set([
  'conecta_a',
  'abastece_a',
  'afecta_a',
  'depende_de',
  'ubicado_en',
]);

const DEFAULT_TYPES: OntologyEntityTypeDef[] = [
  {
    id: 'acopio',
    label: 'Centro de acopio',
    flow: 'centros',
    default_ttl_hours: 48,
    default_severity: 'P5_insumos',
    initial_state: 'activo',
    is_builtin: true,
    description: 'Punto físico que recibe y clasifica donaciones.',
    aliases: ['centro de acopio', 'punto de acopio', 'recibe donaciones', 'acopio'],
    evidence_refs: ['fase1.intake.acopio'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'activo', label: 'Activo', tone: 'normal' },
      { id: 'casi_lleno', label: 'Casi lleno', tone: 'warning' },
      { id: 'saturado', label: 'Saturado', tone: 'critical' },
      { id: 'reubicado', label: 'Reubicado', tone: 'warning' },
      { id: 'cerrado_temporal', label: 'Cerrado temporal', tone: 'terminal', is_terminal: false },
    ],
    actions: [
      { id: 'confirm_active', label: 'Sigue activo', to_state: 'activo', priority_order: 1 },
      { id: 'mark_almost_full', label: 'Casi lleno', to_state: 'casi_lleno', priority_order: 2 },
      { id: 'mark_saturated', label: 'Saturado', to_state: 'saturado', impact_check: true, priority_order: 3 },
      {
        id: 'relocate',
        label: 'Cambió sede',
        to_state: 'reubicado',
        required_field: 'new_address',
        required_field_placeholder: 'Nueva dirección o referencia (ej. Parque Central, frente a iglesia)',
        impact_check: true,
        priority_order: 4,
      },
      {
        id: 'close_temp',
        label: 'Cerró temporal',
        to_state: 'cerrado_temporal',
        required_field: 'note',
        required_field_placeholder: 'Motivo del cierre y horario estimado de reapertura',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 5,
      },
    ],
  },
  {
    id: 'albergue',
    label: 'Albergue / Refugio',
    flow: 'centros',
    default_ttl_hours: 24,
    default_severity: 'P4_refugio',
    initial_state: 'activo',
    is_builtin: true,
    description: 'Refugio temporal para familias evacuadas.',
    aliases: ['albergue', 'refugio', 'refugio temporal', 'albergue temporal'],
    evidence_refs: ['fase1.intake.albergue'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'activo', label: 'Con cupos', tone: 'normal' },
      { id: 'casi_lleno', label: 'Casi lleno', tone: 'warning' },
      { id: 'saturado', label: 'Sin cupo', tone: 'critical' },
      { id: 'reubicado', label: 'Reubicado', tone: 'warning' },
      { id: 'cerrado_temporal', label: 'Cerrado temporal', tone: 'terminal' },
    ],
    actions: [
      { id: 'confirm_active', label: 'Con cupos', to_state: 'activo', priority_order: 1 },
      { id: 'mark_almost_full', label: 'Casi lleno', to_state: 'casi_lleno', impact_check: true, priority_order: 2 },
      {
        id: 'mark_saturated',
        label: 'Sin cupo',
        to_state: 'saturado',
        required_field: 'note',
        required_field_placeholder: 'Indicar albergue alterno si existe',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 3,
      },
      {
        id: 'relocate',
        label: 'Reubicado',
        to_state: 'reubicado',
        required_field: 'new_address',
        required_field_placeholder: 'Nueva ubicación del refugio',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 4,
      },
      {
        id: 'close_temp',
        label: 'Cerró temporal',
        to_state: 'cerrado_temporal',
        required_field: 'note',
        required_field_placeholder: 'Motivo de cierre y traslado de personas',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 5,
      },
    ],
  },
  {
    id: 'organizacion',
    label: 'Organización / Brigada',
    flow: 'centros',
    default_ttl_hours: 48,
    default_severity: 'P5_insumos',
    initial_state: 'activo',
    is_builtin: true,
    description: 'Colectivo, ONG o brigada comunitaria activa.',
    aliases: ['organizacion', 'brigada', 'ong', 'colectivo', 'brigada comunitaria'],
    evidence_refs: ['fase1.intake.organizacion'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'activo', label: 'Operativa', tone: 'normal' },
      { id: 'en_pausa', label: 'En pausa', tone: 'warning' },
      { id: 'reubicado', label: 'Cambió base', tone: 'warning' },
      { id: 'finalizado', label: 'Operación finalizada', tone: 'terminal', is_terminal: true },
    ],
    actions: [
      { id: 'confirm_active', label: 'Sigue operativa', to_state: 'activo', priority_order: 1 },
      { id: 'pause_ops', label: 'En pausa', to_state: 'en_pausa', priority_order: 2 },
      {
        id: 'relocate_base',
        label: 'Cambió base',
        to_state: 'reubicado',
        required_field: 'new_address',
        required_field_placeholder: 'Nueva base o punto de encuentro operativo',
        priority_order: 3,
      },
      {
        id: 'finish_ops',
        label: 'Finalizó',
        to_state: 'finalizado',
        required_field: 'note',
        required_field_placeholder: 'Confirmación de cierre de jornada/operación',
        impact_check: true,
        priority_order: 4,
      },
    ],
  },
  {
    id: 'necesidad',
    label: 'Necesidad urgente',
    flow: 'necesidades',
    default_ttl_hours: 12,
    default_severity: 'P3_agua_salud',
    initial_state: 'abierta',
    is_builtin: true,
    description: 'Faltante puntual de agua, insumos, salud o apoyo logístico.',
    aliases: ['necesidad', 'necesidad urgente', 'faltante', 'pedido urgente'],
    evidence_refs: ['fase1.intake.necesidad'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'abierta', label: 'Abierta', tone: 'critical' },
      { id: 'en_atencion', label: 'En atención', tone: 'warning' },
      { id: 'parcial', label: 'Cubierta parcial', tone: 'warning' },
      { id: 'cubierta', label: 'Cubierta', tone: 'normal' },
      { id: 'sin_efecto', label: 'Sin efecto', tone: 'terminal', is_terminal: true },
    ],
    actions: [
      { id: 'still_open', label: 'Sigue abierta', to_state: 'abierta', priority_order: 1 },
      {
        id: 'in_progress',
        label: 'En atención',
        to_state: 'en_atencion',
        required_field: 'note',
        required_field_placeholder: 'Quién o qué centro está atendiendo el pedido',
        priority_order: 2,
      },
      { id: 'partial', label: 'Cubierta parcial', to_state: 'parcial', priority_order: 3 },
      {
        id: 'resolved',
        label: 'Cubierta',
        to_state: 'cubierta',
        required_field: 'note',
        required_field_placeholder: 'Evidencia o confirmación de entrega',
        impact_check: true,
        priority_order: 4,
      },
      {
        id: 'void_need',
        label: 'Sin efecto',
        to_state: 'sin_efecto',
        required_field: 'note',
        required_field_placeholder: 'Motivo (duplicado, falsa alarma o reubicado)',
        priority_order: 5,
      },
    ],
  },
  {
    id: 'via',
    label: 'Vía / Puente / Acceso',
    flow: 'vias_alertas',
    default_ttl_hours: 6,
    default_severity: 'P2_puentes_vias',
    initial_state: 'en_evaluacion',
    is_builtin: true,
    description: 'Estado transitable de carreteras, puentes y accesos críticos.',
    aliases: ['via', 'vía', 'puente', 'carretera', 'acceso', 'via cerrada'],
    evidence_refs: ['fase1.intake.via'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'habilitada', label: 'Habilitada', tone: 'normal' },
      { id: 'paso_parcial', label: 'Paso parcial', tone: 'warning' },
      { id: 'cerrada_total', label: 'Cerrada total', tone: 'critical' },
      { id: 'en_evaluacion', label: 'En evaluación', tone: 'warning' },
    ],
    actions: [
      { id: 'open_road', label: 'Habilitada', to_state: 'habilitada', impact_check: true, priority_order: 1 },
      {
        id: 'partial_road',
        label: 'Paso parcial',
        to_state: 'paso_parcial',
        required_field: 'alternate_route',
        required_field_placeholder: 'Restricción (ej. solo 4x4, un carril) o ruta alterna',
        impact_check: true,
        priority_order: 2,
      },
      {
        id: 'close_road',
        label: 'Cerrada total',
        to_state: 'cerrada_total',
        required_field: 'alternate_route',
        required_field_placeholder: 'Causa y ruta alterna recomendada (obligatorio)',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 3,
      },
      { id: 'evaluating', label: 'En evaluación', to_state: 'en_evaluacion', priority_order: 4 },
    ],
  },
  {
    id: 'alerta',
    label: 'Alerta climática / operativa',
    flow: 'vias_alertas',
    default_ttl_hours: 6,
    default_severity: 'P1_vida_rescate',
    initial_state: 'vigente',
    is_builtin: true,
    description: 'Advertencia meteorológica, evacuación o riesgo activo.',
    aliases: ['alerta', 'alerta climatica', 'evacuacion', 'advertencia', 'inamhi'],
    evidence_refs: ['fase1.intake.alerta'],
    lifecycle_state: 'published',
    updated_at: '2026-12-22T09:30:00-05:00',
    states: [
      { id: 'vigente', label: 'Vigente', tone: 'warning' },
      { id: 'escalada', label: 'Crítica / Escalada', tone: 'critical' },
      { id: 'en_monitoreo', label: 'En monitoreo', tone: 'normal' },
      { id: 'levantada', label: 'Levantada', tone: 'terminal', is_terminal: true },
    ],
    actions: [
      { id: 'confirm_active_alert', label: 'Sigue vigente', to_state: 'vigente', priority_order: 1 },
      {
        id: 'escalate_alert',
        label: 'Escalar a P1',
        to_state: 'escalada',
        required_field: 'note',
        required_field_placeholder: 'Impacto en vidas, evacuaciones o fuente oficial',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 2,
      },
      { id: 'monitor_alert', label: 'En monitoreo', to_state: 'en_monitoreo', priority_order: 3 },
      {
        id: 'lift_alert',
        label: 'Levantar alerta',
        to_state: 'levantada',
        required_field: 'note',
        required_field_placeholder: 'Fuente oficial que confirma fin de alerta',
        requires_double_confirm: true,
        impact_check: true,
        priority_order: 4,
      },
    ],
  },
];

function cloneTypes(types: OntologyEntityTypeDef[]): OntologyEntityTypeDef[] {
  return types.map((t) => ({
    ...t,
    aliases: [...(t.aliases || [])],
    evidence_refs: [...(t.evidence_refs || [])],
    states: t.states.map((s) => ({ ...s })),
    actions: t.actions.map((a) => ({ ...a, allowed_from: a.allowed_from ? [...a.allowed_from] : undefined })),
  }));
}

function hashTypes(types: OntologyEntityTypeDef[]): string {
  const canonical = cloneTypes(types)
    .map((t) => ({
      id: t.id,
      label: t.label,
      flow: t.flow,
      default_ttl_hours: t.default_ttl_hours,
      default_severity: t.default_severity,
      initial_state: t.initial_state,
      description: t.description,
      aliases: [...t.aliases].sort(),
      states: t.states,
      actions: t.actions,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

const publishedVersions: OntologyVersionRecord[] = [
  {
    version: 1,
    published_at: '2026-12-22T09:30:00-05:00',
    content_hash: hashTypes(DEFAULT_TYPES),
    types: cloneTypes(DEFAULT_TYPES),
  },
];

let activeVersionNumber = 1;
let candidateVersion: OntologyCandidateRecord | null = null;

const entityTypesMap = new Map<string, OntologyEntityTypeDef>(
  DEFAULT_TYPES.map((t) => [t.id, cloneTypes([t])[0]])
);

const edgesStore = new Map<string, OntologyEdge>();
/** Relaciones automáticas que el equipo borró: `bootstrapAutoEdges` no las vuelve a crear. */
const removedAutoEdges = new Set<string>();

const edgeKey = (e: { from_code: string; relation: string; to_code: string }) =>
  `${e.from_code}|${e.relation}|${e.to_code}`;

/** Una versión guardada puede ser anterior a un tipo base nuevo del código: se suma sin tocar la versión. */
function withMissingDefaults(types: OntologyEntityTypeDef[]): OntologyEntityTypeDef[] {
  return [...types, ...cloneTypes(DEFAULT_TYPES.filter((d) => !types.some((t) => t.id === d.id)))];
}

function rebuildLiveMap(types: OntologyEntityTypeDef[]): void {
  entityTypesMap.clear();
  for (const t of withMissingDefaults(cloneTypes(types))) entityTypesMap.set(t.id, t);
}

// ---------------------------------------------------------------------------
// Persistencia: se guarda lo que decidió el equipo, no lo que el código calcula
// ---------------------------------------------------------------------------
const SNAPSHOT = 'ontology';

interface OntologySnapshot {
  active_version: number;
  /** Desde la versión 2: la 1 sale del código. */
  published: OntologyVersionRecord[];
  candidate: OntologyCandidateRecord | null;
  /** Las automáticas sin verificar no se guardan: se recalculan al arrancar. */
  edges: OntologyEdge[];
  removed_auto_edges: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const areStrings = (...values: unknown[]) => values.every((v) => typeof v === 'string');
const isStringList = (v: unknown) => Array.isArray(v) && areStrings(...v);
const isListOf = (v: unknown, check: (item: unknown) => boolean) => Array.isArray(v) && v.length > 0 && v.every(check);

function isTypeDef(v: unknown): v is OntologyEntityTypeDef {
  return (
    isObject(v) &&
    areStrings(v.id, v.label, v.flow, v.default_severity, v.initial_state, v.description, v.lifecycle_state, v.updated_at) &&
    Number.isFinite(v.default_ttl_hours) &&
    typeof v.is_builtin === 'boolean' &&
    isStringList(v.aliases) &&
    isStringList(v.evidence_refs) &&
    isListOf(v.states, (s) => isObject(s) && areStrings(s.id, s.label, s.tone)) &&
    isListOf(
      v.actions,
      (a) => isObject(a) && areStrings(a.id, a.label, a.to_state) && (a.allowed_from === undefined || isStringList(a.allowed_from))
    )
  );
}

function isVersion(v: unknown): v is OntologyVersionRecord {
  return (
    isObject(v) && Number.isInteger(v.version) && (v.version as number) > 1 && areStrings(v.published_at, v.content_hash) && isListOf(v.types, isTypeDef)
  );
}

function isCandidate(v: unknown): v is OntologyCandidateRecord {
  return isObject(v) && Number.isInteger(v.parent_version) && areStrings(v.created_at, v.content_hash) && isListOf(v.types, isTypeDef);
}

function isEdge(v: unknown): v is OntologyEdge {
  return (
    isObject(v) &&
    areStrings(v.id, v.from_code, v.to_code, v.source, v.data_verification, v.created_at) &&
    ALLOWED_RELATIONS.has(v.relation as OntologyRelation) &&
    typeof v.verified_by_human === 'boolean' &&
    (v.match_rate === null || Number.isFinite(v.match_rate)) &&
    (v.note === null || typeof v.note === 'string')
  );
}

function hydrateOntology(): void {
  const saved = loadPersisted<unknown>(SNAPSHOT);
  if (saved === null) return;
  const data = isObject(saved) ? saved : {};
  let discarded = 0;
  const valid = <T>(raw: unknown, check: (v: unknown) => v is T): T[] => {
    const rows: unknown[] = Array.isArray(raw) ? raw : [];
    const kept = rows.filter(check);
    discarded += rows.length - kept.length;
    return kept;
  };

  publishedVersions.push(...valid(data.published, isVersion).sort((a, b) => a.version - b.version));
  const active = publishedVersions.find((v) => v.version === data.active_version) ?? publishedVersions[publishedVersions.length - 1];
  activeVersionNumber = active.version;
  rebuildLiveMap(active.types);
  if (isCandidate(data.candidate)) candidateVersion = data.candidate;
  else if (data.candidate) discarded += 1;
  for (const edge of valid(data.edges, isEdge)) edgesStore.set(edge.id, edge);
  for (const key of valid(data.removed_auto_edges, (v): v is string => typeof v === 'string')) removedAutoEdges.add(key);

  if (discarded > 0) console.error(`[persistencia] Ontología: ${discarded} registro(s) no válidos se ignoraron.`);
}

hydrateOntology();

/** Aplica un cambio del equipo y lo guarda. Si no se puede guardar, deja todo como estaba. */
function saveOrUndo<T>(change: () => T): T | 'not_saved' {
  const before = {
    versions: [...publishedVersions],
    active: activeVersionNumber,
    candidate: candidateVersion,
    edges: [...edgesStore],
    removed: [...removedAutoEdges],
  };
  const result = change();
  const saved = savePersisted<OntologySnapshot>(SNAPSHOT, {
    active_version: activeVersionNumber,
    published: publishedVersions.filter((v) => v.version > 1),
    candidate: candidateVersion,
    edges: Array.from(edgesStore.values()).filter((e) => e.source !== 'auto_regla' || e.verified_by_human),
    removed_auto_edges: [...removedAutoEdges],
  });
  if (saved) return result;

  publishedVersions.splice(0, publishedVersions.length, ...before.versions);
  activeVersionNumber = before.active;
  candidateVersion = before.candidate;
  rebuildLiveMap(getActiveOntologyVersion().types);
  edgesStore.clear();
  for (const [id, edge] of before.edges) edgesStore.set(id, edge);
  removedAutoEdges.clear();
  for (const key of before.removed) removedAutoEdges.add(key);
  return 'not_saved';
}

export function listEntityTypes(): OntologyEntityTypeDef[] {
  return Array.from(entityTypesMap.values());
}

export function isKnownCategory(categoryId: string): boolean {
  return entityTypesMap.has(String(categoryId || '').trim().toLowerCase());
}

export function getEntityTypeDef(categoryId: string): OntologyEntityTypeDef | null {
  const exact = entityTypesMap.get(String(categoryId || '').trim().toLowerCase());
  return exact || null;
}

export function resolveEntityTypeByTerm(query: string): OntologyEntityTypeDef | null {
  const q = String(query || '').trim();
  if (!q) return null;
  const exact = getEntityTypeDef(q);
  if (exact) return exact;
  const nq = normalizeTerm(q);
  const cq = compactTerm(q);
  for (const t of entityTypesMap.values()) {
    if (normalizeTerm(t.id) === nq || compactTerm(t.id) === cq) return t;
    if (normalizeTerm(t.label) === nq || compactTerm(t.label) === cq) return t;
    if ((t.aliases || []).some((alias) => termsEqual(q, alias) || compactTerm(alias) === cq)) return t;
  }
  return null;
}

export function suggestEntityTypes(query: string, limit = 5): Array<{ term: string; label: string }> {
  const q = normalizeTerm(query);
  const scored = listEntityTypes()
    .map((t) => {
      const hay = [t.id, t.label, ...(t.aliases || [])].map(normalizeTerm).join(' ');
      const hit = q && (hay.includes(q) || q.includes(normalizeTerm(t.id)));
      return { term: t.id, label: t.label, hit: Boolean(hit) };
    })
    .filter((row) => row.hit || !q)
    .slice(0, limit)
    .map(({ term, label }) => ({ term, label }));
  return scored;
}

export function getStateLabel(categoryId: string, stateId: string): string {
  const def = getEntityTypeDef(categoryId);
  const found = def?.states.find((s) => s.id === stateId);
  if (found) return found.label;
  const legacy: Record<string, string> = {
    activo: 'Activo',
    casi_lleno: 'Casi lleno',
    saturado: 'Saturado',
    cerrado_temporal: 'Cerrado temporal',
    reubicado: 'Reubicado',
  };
  return legacy[stateId] || stateId.replace(/_/g, ' ');
}

export function getDefaultSeverity(categoryId: string): OntologySeverity {
  return getEntityTypeDef(categoryId)?.default_severity || 'P5_insumos';
}

export function getDefaultTtl(categoryId: string): number {
  return getEntityTypeDef(categoryId)?.default_ttl_hours || 24;
}

export function getFlowForCategory(categoryId: string): OntologyFlow {
  return getEntityTypeDef(categoryId)?.flow || 'centros';
}

export function getInitialStateForCategory(categoryId: string): string {
  return getEntityTypeDef(categoryId)?.initial_state || 'activo';
}

export function getActiveOntologyVersion(): OntologyVersionRecord {
  return publishedVersions.find((v) => v.version === activeVersionNumber) || publishedVersions[0];
}

export function listOntologyVersions(): {
  active: number;
  published: Array<{ version: number; published_at: string; content_hash: string; type_count: number }>;
  candidate: { created_at: string; parent_version: number; content_hash: string; type_count: number } | null;
} {
  return {
    active: activeVersionNumber,
    published: publishedVersions.map((v) => ({
      version: v.version,
      published_at: v.published_at,
      content_hash: v.content_hash,
      type_count: v.types.length,
    })),
    candidate: candidateVersion
      ? {
          created_at: candidateVersion.created_at,
          parent_version: candidateVersion.parent_version,
          content_hash: candidateVersion.content_hash,
          type_count: candidateVersion.types.length,
        }
      : null,
  };
}

export function getCandidateTypes(): OntologyEntityTypeDef[] | null {
  return candidateVersion ? cloneTypes(candidateVersion.types) : null;
}

function sanitizeSlugId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
}

export function upsertEntityType(input: {
  id: string;
  label: string;
  flow: OntologyFlow;
  default_ttl_hours: number;
  default_severity: OntologySeverity;
  initial_state: string;
  description?: string;
  aliases?: string[];
  evidence_refs?: string[];
  states: OntologyStateDef[];
  actions: OntologyActionDef[];
}): OntologyEntityTypeDef | 'not_saved' {
  const id = sanitizeSlugId(input.id);
  if (!id || id.length < 2) {
    throw new Error('Identificador de tipo inválido (usa letras/números/guión bajo, mín. 2 caracteres).');
  }
  if (!input.label.trim()) {
    throw new Error('La etiqueta del tipo operativo es obligatoria.');
  }
  if (!Array.isArray(input.states) || input.states.length < 2) {
    throw new Error('Define al menos 2 estados válidos para el tipo operativo.');
  }
  const cleanStates = input.states.map((s) => ({
    id: sanitizeSlugId(s.id),
    label: s.label.trim().slice(0, 40),
    tone: s.tone || 'normal',
    is_terminal: Boolean(s.is_terminal),
  })).filter((s) => s.id && s.label);

  const validStateIds = new Set(cleanStates.map((s) => s.id));
  const initialState = validStateIds.has(sanitizeSlugId(input.initial_state))
    ? sanitizeSlugId(input.initial_state)
    : cleanStates[0].id;

  const cleanActions: OntologyActionDef[] = (input.actions || [])
    .map((a, idx) => ({
      id: sanitizeSlugId(a.id || `act_${idx}`),
      label: a.label.trim().slice(0, 36),
      to_state: sanitizeSlugId(a.to_state),
      allowed_from: Array.isArray(a.allowed_from)
        ? a.allowed_from.map(sanitizeSlugId).filter((fid) => validStateIds.has(fid))
        : undefined,
      required_field: a.required_field || 'none',
      required_field_placeholder: a.required_field_placeholder?.trim().slice(0, 120),
      requires_double_confirm: Boolean(a.requires_double_confirm),
      impact_check: Boolean(a.impact_check),
      priority_order: idx + 1,
    }))
    .filter((a) => a.id && a.label && validStateIds.has(a.to_state));

  if (cleanActions.length === 0) {
    throw new Error('Define al menos 1 acción contextual apuntando a un estado válido.');
  }

  const published = getActiveOntologyVersion();
  const working = withMissingDefaults(cloneTypes(candidateVersion ? candidateVersion.types : published.types));
  const existing = working.find((t) => t.id === id) || entityTypesMap.get(id);
  const aliases = Array.isArray(input.aliases)
    ? input.aliases.map((a) => a.trim()).filter(Boolean).slice(0, 12)
    : existing?.aliases || [input.label.trim()];
  const record: OntologyEntityTypeDef = {
    id,
    label: input.label.trim().slice(0, 48),
    flow: input.flow,
    default_ttl_hours: Math.min(Math.max(Math.round(Number(input.default_ttl_hours) || 24), 1), 168),
    default_severity: input.default_severity,
    initial_state: initialState,
    is_builtin: existing ? existing.is_builtin : false,
    description: (input.description || existing?.description || 'Tipo operativo personalizado.').trim().slice(0, 160),
    aliases,
    evidence_refs: Array.isArray(input.evidence_refs)
      ? input.evidence_refs.map((e) => e.trim()).filter(Boolean).slice(0, 12)
      : existing?.evidence_refs || [`candidate.${id}`],
    lifecycle_state: 'candidate',
    states: cleanStates,
    actions: cleanActions,
    updated_at: new Date().toISOString(),
  };

  const nextTypes = working.filter((t) => t.id !== id);
  nextTypes.push(record);
  return saveOrUndo(() => {
    candidateVersion = {
      created_at: new Date().toISOString(),
      parent_version: activeVersionNumber,
      content_hash: hashTypes(nextTypes),
      types: nextTypes,
    };
    return record;
  });
}

interface PublishResult {
  idempotent: boolean;
  version: OntologyVersionRecord;
}

export function publishOntologyCandidate(): PublishResult | 'not_saved' {
  return saveOrUndo(applyCandidate);
}

function applyCandidate(): PublishResult {
  const sourceTypes = candidateVersion ? candidateVersion.types : getActiveOntologyVersion().types;
  const contentHash = hashTypes(sourceTypes);
  const active = getActiveOntologyVersion();
  if (active.content_hash === contentHash) {
    candidateVersion = null;
    return { idempotent: true, version: active };
  }
  const already = publishedVersions.find((v) => v.content_hash === contentHash);
  if (already && already.version === activeVersionNumber) {
    candidateVersion = null;
    return { idempotent: true, version: already };
  }

  const nextVersion: OntologyVersionRecord = {
    version: Math.max(...publishedVersions.map((v) => v.version)) + 1,
    published_at: new Date().toISOString(),
    content_hash: contentHash,
    types: cloneTypes(sourceTypes).map((t) => ({ ...t, lifecycle_state: 'published' })),
  };
  publishedVersions.push(nextVersion);
  activeVersionNumber = nextVersion.version;
  rebuildLiveMap(nextVersion.types);
  candidateVersion = null;
  return { idempotent: false, version: nextVersion };
}

export function listOntologyEdges(itemCode?: string): OntologyEdge[] {
  const all = Array.from(edgesStore.values());
  if (!itemCode) return all.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const code = itemCode.trim();
  return all.filter((e) => e.from_code === code || e.to_code === code);
}

interface EdgeInput {
  from_code: string;
  to_code: string;
  relation: OntologyRelation;
  source?: OntologyEdge['source'];
  verified_by_human?: boolean;
  data_verification?: DataVerificationStatus;
  match_rate?: number | null;
  note?: string | null;
}

export function addOntologyEdge(input: EdgeInput): OntologyEdge | 'not_saved' {
  return saveOrUndo(() => {
    const edge = insertEdge(input);
    removedAutoEdges.delete(edgeKey(edge));
    return edge;
  });
}

function insertEdge(input: EdgeInput): OntologyEdge {
  const from = input.from_code.trim();
  const to = input.to_code.trim();
  if (!from || !to) throw new Error('Especifica código origen y destino.');
  if (from === to) throw new Error('Un nodo no puede enlazarse consigo mismo.');
  if (!ALLOWED_RELATIONS.has(input.relation)) {
    throw new Error(`Relación no permitida: ${input.relation}`);
  }
  const existingKey = edgeKey({ from_code: from, relation: input.relation, to_code: to });
  const existing = Array.from(edgesStore.values()).find((e) => edgeKey(e) === existingKey);
  if (existing) return existing;

  const edge: OntologyEdge = {
    id: `edg_${crypto.randomBytes(4).toString('hex')}`,
    from_code: from,
    to_code: to,
    relation: input.relation,
    source: input.source || 'curador',
    verified_by_human: Boolean(input.verified_by_human),
    data_verification: input.data_verification || (input.verified_by_human ? 'verified' : 'unchecked'),
    match_rate: input.match_rate ?? null,
    note: input.note?.trim().slice(0, 160) || null,
    created_at: new Date().toISOString(),
  };
  edgesStore.set(edge.id, edge);
  return edge;
}

export function deleteOntologyEdge(edgeId: string): boolean | 'not_saved' {
  const edge = edgesStore.get(edgeId.trim());
  if (!edge) return false;
  return saveOrUndo(() => {
    if (edge.source === 'auto_regla') removedAutoEdges.add(edgeKey(edge));
    return edgesStore.delete(edge.id);
  });
}

export function confirmOntologyEdgeByHuman(edgeId: string): OntologyEdge | null | 'not_saved' {
  const edge = edgesStore.get(edgeId.trim());
  if (!edge) return null;
  if (edge.data_verification === 'rejected') {
    throw new Error('No se puede marcar como verificada una relación rechazada por los datos (<50% de coincidencia).');
  }
  return saveOrUndo(() => {
    const confirmed = { ...edge, verified_by_human: true };
    edgesStore.set(edge.id, confirmed);
    return confirmed;
  });
}

export function updateEdgeDataVerification(
  edgeId: string,
  status: DataVerificationStatus,
  matchRate: number | null
): void {
  const edge = edgesStore.get(edgeId);
  if (!edge) return;
  edge.data_verification = status;
  edge.match_rate = matchRate;
}

/**
 * Deterministically links real Fase 1 items sharing the same province so
 * curators immediately see realistic impact alerts (roads/alerts -> centers/needs).
 * Zero PII; every automatic edge is flagged source='auto_regla', verified_by_human=false.
 */
export function bootstrapAutoEdges(
  items: Array<{ code: string; category: string; province: string; city: string }>
): number {
  let created = 0;
  const suggest = (input: EdgeInput) => {
    if (!removedAutoEdges.has(edgeKey(input))) insertEdge(input);
  };
  const byProv = new Map<string, typeof items>();
  for (const it of items) {
    const prov = (it.province || '').trim().toLowerCase();
    if (!prov || prov === 'por confirmar' || prov === 'nacional') continue;
    const list = byProv.get(prov) || [];
    list.push(it);
    byProv.set(prov, list);
  }

  for (const [, group] of byProv) {
    const roads = group.filter((g) => g.category === 'via');
    const alerts = group.filter((g) => g.category === 'alerta');
    const centers = group.filter((g) => g.category === 'acopio' || g.category === 'albergue');
    const needs = group.filter((g) => g.category === 'necesidad');

    for (const r of roads) {
      for (const target of [...centers, ...needs].slice(0, 4)) {
        const before = edgesStore.size;
        suggest({
          from_code: r.code,
          to_code: target.code,
          relation: 'conecta_a',
          source: 'auto_regla',
          verified_by_human: false,
          note: `Relación sugerida en provincia ${r.province} (confirmar en campo).`,
        });
        if (edgesStore.size > before) created += 1;
      }
    }
    for (const al of alerts) {
      for (const target of [...roads, ...centers].slice(0, 4)) {
        const before = edgesStore.size;
        suggest({
          from_code: al.code,
          to_code: target.code,
          relation: 'afecta_a',
          source: 'auto_regla',
          verified_by_human: false,
          note: `Alerta en misma provincia (${al.province}).`,
        });
        if (edgesStore.size > before) created += 1;
      }
    }
    for (const c of centers.slice(0, 2)) {
      for (const n of needs.slice(0, 3)) {
        const before = edgesStore.size;
        suggest({
          from_code: c.code,
          to_code: n.code,
          relation: 'abastece_a',
          source: 'auto_regla',
          verified_by_human: false,
          note: `Posible cobertura en ${c.province}.`,
        });
        if (edgesStore.size > before) created += 1;
      }
    }
  }
  return created;
}

export function validateActionForItem(
  categoryId: string,
  currentState: string,
  targetState: string
): { valid: boolean; action: OntologyActionDef | null; typeDef: OntologyEntityTypeDef | null; error?: string } {
  const typeDef = getEntityTypeDef(categoryId);
  if (!typeDef) {
    return {
      valid: false,
      action: null,
      typeDef: null,
      error: `Categoría desconocida «${categoryId}». No se trata como centro de acopio.`,
    };
  }
  const stateExists = typeDef.states.some((s) => s.id === targetState);
  if (!stateExists) {
    return {
      valid: false,
      action: null,
      typeDef,
      error: `El estado «${targetState}» no es válido para un registro tipo «${typeDef.label}». Estados permitidos: ${typeDef.states.map((s) => s.label).join(', ')}.`,
    };
  }
  const action = typeDef.actions.find((a) => a.to_state === targetState) || null;
  if (action?.allowed_from && action.allowed_from.length > 0 && !action.allowed_from.includes(currentState)) {
    return {
      valid: false,
      action,
      typeDef,
      error: `Transición no permitida desde «${getStateLabel(categoryId, currentState)}» hacia «${getStateLabel(categoryId, targetState)}».`,
    };
  }
  return { valid: true, action, typeDef };
}

export function computeImpactPreview(
  item: { code: string; category: string; title: string; operational_status: string },
  targetState: string,
  allItems: Array<{ code: string; title: string; category: string; province: string; city: string; operational_status: string }>
): ImpactPreviewResult {
  const typeDef = getEntityTypeDef(item.category);
  if (!typeDef) {
    return {
      item_code: item.code,
      target_state: targetState,
      severity: 'P5_insumos',
      requires_double_confirm: true,
      confirm_reason: `Categoría desconocida «${item.category}».`,
      affected_items: [],
      recommended_field: 'none',
      recommended_placeholder: null,
    };
  }
  const action = typeDef.actions.find((a) => a.to_state === targetState) || null;
  const targetDef = typeDef.states.find((s) => s.id === targetState);
  const severity = typeDef.default_severity;
  const itemByCode = new Map(allItems.map((i) => [i.code, i]));

  // BFS up to depth 2 over outgoing & incoming dependency links
  const visited = new Set<string>([item.code]);
  const queue: Array<{ code: string; depth: number }> = [{ code: item.code, depth: 0 }];
  const affected: ImpactPreviewItem[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= 2) continue;

    for (const edge of edgesStore.values()) {
      const nextCode = edge.from_code === current.code ? edge.to_code : edge.to_code === current.code ? edge.from_code : null;
      if (!nextCode || visited.has(nextCode)) continue;
      visited.add(nextCode);

      const node = itemByCode.get(nextCode);
      if (node) {
        affected.push({
          code: node.code,
          title: node.title,
          category: node.category,
          province: node.province,
          city: node.city,
          current_state: node.operational_status,
          relation: edge.relation,
          depth: current.depth + 1,
        });
        queue.push({ code: nextCode, depth: current.depth + 1 });
      }
    }
  }

  const isCriticalOrP1 =
    Boolean(action?.requires_double_confirm) ||
    (severity === 'P1_vida_rescate' && (targetDef?.tone === 'critical' || targetDef?.tone === 'terminal'));

  const reason = isCriticalOrP1
    ? severity === 'P1_vida_rescate'
      ? 'Cambio crítico de prioridad P1 (riesgo directo a vidas o evacuaciones).'
      : `Transición de alto impacto (${action?.label || targetState}) en «${typeDef.label}».`
    : affected.length > 0 && (targetDef?.tone === 'critical' || targetDef?.tone === 'terminal')
      ? `Hay ${affected.length} registro(s) ligados que pueden verse afectados por este cambio.`
      : null;

  return {
    item_code: item.code,
    target_state: targetState,
    severity,
    requires_double_confirm: isCriticalOrP1 || (affected.length >= 2 && targetDef?.tone === 'critical'),
    confirm_reason: reason,
    affected_items: affected.slice(0, 12),
    recommended_field: action?.required_field || 'none',
    recommended_placeholder: action?.required_field_placeholder || null,
  };
}

export function getCertifiedOntologyTerms() {
  return listEntityTypes().map((t) => ({
    term: t.id,
    label: t.label,
    flow: t.flow,
    default_severity: t.default_severity,
    default_ttl_hours: t.default_ttl_hours,
    states: t.states.map((s) => s.id),
    allowed_actions: t.actions.map((a) => `${a.label} -> ${a.to_state}`),
    description: t.description,
    aliases: t.aliases || [],
    lifecycle_state: t.lifecycle_state,
  }));
}

export function exportOntologyJson() {
  const active = getActiveOntologyVersion();
  return {
    format: 'ayudaec-ontology-export/v1',
    generated_at: new Date().toISOString(),
    active_version: active.version,
    content_hash: active.content_hash,
    terms: getCertifiedOntologyTerms(),
    relations: listOntologyEdges().map((e) => ({
      id: e.id,
      from: e.from_code,
      to: e.to_code,
      relation: e.relation,
      source: e.source,
      verified_by_human: e.verified_by_human,
      data_verification: e.data_verification,
      match_rate: e.match_rate,
    })),
    versions: listOntologyVersions(),
  };
}

export function exportOntologyMermaid(): string {
  const lines = ['graph LR'];
  for (const t of listEntityTypes()) {
    lines.push(`  ${t.id}["${t.label.replace(/"/g, '')}"]`);
  }
  for (const e of listOntologyEdges().slice(0, 80)) {
    const from = e.from_code.replace(/[^A-Za-z0-9_]/g, '_');
    const to = e.to_code.replace(/[^A-Za-z0-9_]/g, '_');
    lines.push(`  ${from} -->|${e.relation}| ${to}`);
  }
  return lines.join('\n');
}
