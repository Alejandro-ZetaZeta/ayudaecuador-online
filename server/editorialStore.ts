import crypto from 'node:crypto';
import { EL_NINO_2026_RECORDS } from './elNino2026Seed.ts';
import type {
  EmergencyAlertLevel,
  EmergencySourceRef,
  EmergencyStatus,
  EmergencyTypeId,
  FactCheckAiAnalysis,
  FactCheckItem,
  FactCheckMediaKind,
  FactCheckVerdict,
  NeedCategory,
  RegisteredEmergency,
} from '../src/types/sitedeck.ts';
import { loadPersisted, mergeSavedWithSeeds, refreshUntouched, savePersisted } from './persistence.ts';
import { relabelSources } from './sourceLabels.ts';
import { asText } from './plainText.ts';

const VALID_EMERGENCY_TYPES = new Set<EmergencyTypeId>([
  'inundaciones',
  'deslizamientos',
  'actividad_volcanica',
  'sismo',
  'incendios_forestales',
  'energia_contingencia',
  'sanitaria',
  'otra',
]);

const VALID_ALERT_LEVELS = new Set<EmergencyAlertLevel>([
  'roja',
  'naranja',
  'amarilla',
  'blanca',
  'informativa',
]);

const VALID_EMERGENCY_STATUSES = new Set<EmergencyStatus>([
  'pendiente_validacion',
  'activa_verificada',
  'en_monitoreo',
  'cerrada',
  'rechazada',
]);

const VALID_MEDIA_KINDS = new Set<FactCheckMediaKind>(['url', 'imagen', 'documento', 'texto']);

const VALID_VERDICTS = new Set<FactCheckVerdict>([
  'en_revision',
  'verificado_real',
  'parcialmente_cierto',
  'fuera_de_contexto',
  'falso_manipulado',
]);

const VALID_NEED_CATEGORIES = new Set<NeedCategory>([
  'agua',
  'alimentos',
  'medicina',
  'ropa',
  'voluntarios',
  'logistica',
  'rescate',
  'energia',
  'albergue',
  'saneamiento',
  'salud_mental',
  'conectividad',
  'veterinaria',
]);

function seedElNinoEmergencies(): RegisteredEmergency[] {
  const byId = new Map(EL_NINO_2026_RECORDS.map((r) => [r.id, r]));
  const definitions: Array<{
    seedId: string;
    code: string;
    category: EmergencyTypeId;
    alert_level: EmergencyAlertLevel;
    status: EmergencyStatus;
    provinces: string[];
    cantons: string;
    issuing_org: string;
    recommended_categories: NeedCategory[];
  }> = [
    {
      seedId: 'v-01',
      code: 'EMG-EC-2026-INAMHI94',
      category: 'inundaciones',
      alert_level: 'naranja',
      status: 'activa_verificada',
      provinces: ['Esmeraldas', 'Manabí', 'Santa Elena'],
      cantons: 'Esmeraldas, Manabí, Santa Elena, El Carmen y Flavio Alfaro',
      issuing_org: 'INAMHI',
      recommended_categories: ['agua', 'albergue', 'saneamiento', 'ropa'],
    },
    {
      seedId: 'v-02',
      code: 'EMG-EC-2026-COENAC',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'activa_verificada',
      provinces: ['Guayas', 'El Oro', 'Los Ríos', 'Manabí', 'Esmeraldas'],
      cantons: 'Perfil costero y zonas bajas',
      issuing_org: 'COE Nacional',
      recommended_categories: ['rescate', 'agua', 'alimentos', 'medicina', 'albergue'],
    },
    {
      seedId: 'v-08',
      code: 'EMG-EC-2026-RIOBURRO',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'en_monitoreo',
      provinces: ['Manabí'],
      cantons: 'Manta (río Burro / río Manta)',
      issuing_org: 'Alcaldía de Manta / Última Hora Ecuador',
      recommended_categories: ['rescate', 'albergue', 'agua', 'ropa'],
    },
    {
      seedId: 'v-09',
      code: 'EMG-EC-2026-RIODAULE',
      category: 'inundaciones',
      alert_level: 'naranja',
      status: 'en_monitoreo',
      provinces: ['Guayas'],
      cantons: 'Santa Lucía (río Daule)',
      issuing_org: 'ECU 911 Samborondón',
      recommended_categories: ['agua', 'alimentos', 'albergue', 'saneamiento'],
    },
    {
      seedId: 'v-14',
      code: 'EMG-EC-2026-SNGR23',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'activa_verificada',
      provinces: ['Manabí', 'Los Ríos', 'Guayas', 'Esmeraldas', 'Santa Elena', 'El Oro'],
      cantons: '23 ríos desbordados y 29 en aumento (balance nacional)',
      issuing_org: 'SNGR / Diario Expreso',
      recommended_categories: ['agua', 'alimentos', 'medicina', 'albergue', 'logistica'],
    },
    // Las fuentes de estos avisos no dan un color de alerta: por eso van como informativos.
    ...([
      ['v-23', 'CANITAS', ['Manabí'], 'Charapotó (Cañitas)', 'Diario Extra', 'en_monitoreo'],
      ['v-24', 'RIOPULA', ['Guayas'], 'Daule (Laurel)', 'ECU 911 Samborondón', 'en_monitoreo'],
      ['v-25', 'SANJACINTO', ['Guayas'], 'Naranjal', 'ECU 911 Samborondón', 'en_monitoreo'],
      ['v-26', 'GUAYAQUIL', ['Guayas'], 'Guayaquil', 'ECU 911', 'en_monitoreo'],
      ['v-27', 'PRONOSTICO', [], 'Costa, Sierra y Galápagos', 'COE Nacional', 'activa_verificada'],
      ['v-28', 'MONTECRISTI', ['Manabí'], 'Montecristi', 'El Diario', 'en_monitoreo'],
    ] as [string, string, string[], string, string, EmergencyStatus][]).map(([seedId, code, provinces, cantons, issuing_org, status]) => ({
      seedId, code: `EMG-EC-2026-${code}`, category: 'inundaciones' as const, alert_level: 'informativa' as const, status, provinces, cantons, issuing_org,
      recommended_categories: ['agua', 'alimentos', 'albergue'] as NeedCategory[],
    })),
  ];

  const out: RegisteredEmergency[] = [];
  for (const def of definitions) {
    const rec = byId.get(def.seedId);
    if (!rec) continue;
    out.push({
      id: `emg_seed_${def.seedId}`,
      code: def.code,
      title: rec.title,
      category: def.category,
      alert_level: def.alert_level,
      status: def.status,
      provinces: def.provinces,
      cantons: def.cantons,
      issuing_org: def.issuing_org,
      summary: rec.summary,
      event_date: rec.published_at.slice(0, 10),
      sources: [
        {
          label: rec.source_name,
          url: rec.source_uri,
          added_at: rec.published_at,
        },
        ...(rec.earlier ?? []).map((e) => ({ label: e.source_name, url: e.source_uri, added_at: e.published_at })),
      ],
      recommended_categories: def.recommended_categories,
      submitted_by_role: 'curated_seed',
      validated_by_role: def.status === 'activa_verificada' ? 'official_source_seed' : null,
      validation_note: rec.verification_note || `Registro curado con la fuente del ${rec.published_at.slice(0, 10)}.`,
      created_at: rec.published_at,
      updated_at: rec.published_at,
    });
  }
  return out;
}

const emergenciesStore: RegisteredEmergency[] = seedElNinoEmergencies();
const factChecksStore: FactCheckItem[] = [];

interface EditorialPersistedState {
  emergencies: RegisteredEmergency[];
  fact_checks: FactCheckItem[];
}

function persistEditorialState(): boolean {
  return savePersisted<EditorialPersistedState>('editorial', {
    emergencies: emergenciesStore,
    fact_checks: factChecksStore,
  });
}

const savedEditorial = loadPersisted<EditorialPersistedState>('editorial');
if (savedEditorial) {
  if (Array.isArray(savedEditorial.emergencies)) {
    const validEmergencies = savedEditorial.emergencies.filter(
      (item) => item && typeof item.id === 'string'
    );
    const merged = mergeSavedWithSeeds(emergenciesStore, refreshUntouched(emergenciesStore, validEmergencies).map(relabelSources));
    emergenciesStore.splice(0, emergenciesStore.length, ...merged);
  }
  if (Array.isArray(savedEditorial.fact_checks)) {
    const validFactChecks = savedEditorial.fact_checks.filter(
      (item) => item && typeof item.id === 'string'
    );
    factChecksStore.splice(0, factChecksStore.length, ...validFactChecks);
  }
}

export function isValidEmergencyType(raw: unknown): raw is EmergencyTypeId {
  return VALID_EMERGENCY_TYPES.has(asText(raw) as EmergencyTypeId);
}

export function isValidAlertLevel(raw: unknown): raw is EmergencyAlertLevel {
  return VALID_ALERT_LEVELS.has(asText(raw) as EmergencyAlertLevel);
}

export function isValidEmergencyStatus(raw: unknown): raw is EmergencyStatus {
  return VALID_EMERGENCY_STATUSES.has(asText(raw) as EmergencyStatus);
}

export function isValidMediaKind(raw: unknown): raw is FactCheckMediaKind {
  return VALID_MEDIA_KINDS.has(asText(raw) as FactCheckMediaKind);
}

export function isValidVerdict(raw: unknown): raw is FactCheckVerdict {
  return VALID_VERDICTS.has(asText(raw) as FactCheckVerdict);
}

export function listEmergencies(filters?: {
  status?: string;
  category?: string;
  province?: string;
  includeUnvalidated?: boolean;
}): RegisteredEmergency[] {
  const statusFilter = (filters?.status || '').trim();
  const categoryFilter = (filters?.category || '').trim();
  const provinceFilter = (filters?.province || '').trim().toLowerCase();
  const includeUnvalidated = filters?.includeUnvalidated !== false;

  return emergenciesStore
    .filter((em) => {
      if (!includeUnvalidated && em.status !== 'activa_verificada' && em.status !== 'en_monitoreo') {
        return false;
      }
      if (statusFilter && em.status !== statusFilter) return false;
      if (categoryFilter && em.category !== categoryFilter) return false;
      if (
        provinceFilter &&
        !em.provinces.some((p) => p.toLowerCase() === provinceFilter)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function getActiveValidatedEmergencies(): RegisteredEmergency[] {
  return listEmergencies({ includeUnvalidated: false });
}

export function getEmergencyById(id: string): RegisteredEmergency | null {
  return emergenciesStore.find((e) => e.id === id) || null;
}

export function createEmergency(input: {
  title: string;
  category: EmergencyTypeId;
  alert_level: EmergencyAlertLevel;
  provinces: string[];
  cantons: string;
  issuing_org: string;
  summary: string;
  event_date: string;
  sources: EmergencySourceRef[];
  recommended_categories: NeedCategory[];
  submitted_by_role: string;
  auto_validate_by_editor: boolean;
}): RegisteredEmergency {
  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const code = `EMG-EC-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const cleanCats = input.recommended_categories.filter((c) => VALID_NEED_CATEGORIES.has(c));
  const record: RegisteredEmergency = {
    id: `emg_${crypto.randomBytes(6).toString('hex')}`,
    code,
    title: input.title,
    category: input.category,
    alert_level: input.alert_level,
    status: input.auto_validate_by_editor ? 'activa_verificada' : 'pendiente_validacion',
    provinces: input.provinces,
    cantons: input.cantons,
    issuing_org: input.issuing_org,
    summary: input.summary,
    event_date: input.event_date,
    sources: input.sources,
    recommended_categories: cleanCats,
    submitted_by_role: input.submitted_by_role,
    validated_by_role: input.auto_validate_by_editor ? input.submitted_by_role : null,
    validation_note: input.auto_validate_by_editor
      ? 'Registrada y validada con fuente por editor verificado.'
      : null,
    created_at: now,
    updated_at: now,
  };

  emergenciesStore.unshift(record);
  persistEditorialState();
  return record;
}

export function updateEmergencyStatus(
  id: string,
  nextStatus: EmergencyStatus,
  actorRole: string,
  note?: string,
  extraSource?: EmergencySourceRef | null
): RegisteredEmergency | null {
  const em = emergenciesStore.find((e) => e.id === id);
  if (!em) return null;
  em.status = nextStatus;
  em.validated_by_role = actorRole;
  em.validation_note = note?.trim().slice(0, 300) || null;
  if (extraSource && extraSource.url) {
    em.sources.push(extraSource);
  }
  em.updated_at = new Date().toISOString();
  persistEditorialState();
  return em;
}

// ---------------------------------------------------------------------------
// Journalist Fact-Check & Anti-Disinformation Registry
// ---------------------------------------------------------------------------
export function computeContentSha256(input: {
  fileBufferBase64?: string | null;
  sourceUrl?: string;
  claimSummary?: string;
}): string {
  const hash = crypto.createHash('sha256');
  if (input.fileBufferBase64) {
    hash.update(Buffer.from(input.fileBufferBase64, 'base64'));
  } else {
    hash.update(`${(input.sourceUrl || '').trim().toLowerCase()}|${(input.claimSummary || '').trim()}`);
  }
  return hash.digest('hex');
}

export function listFactChecks(filters?: {
  verdict?: string;
  media_kind?: string;
  q?: string;
}): FactCheckItem[] {
  const verdict = (filters?.verdict || '').trim();
  const kind = (filters?.media_kind || '').trim();
  const q = (filters?.q || '').trim().toLowerCase();

  return factChecksStore
    .filter((item) => {
      if (verdict && item.verdict !== verdict) return false;
      if (kind && item.media_kind !== kind) return false;
      if (q) {
        const hay = `${item.folio} ${item.headline} ${item.claim_summary} ${item.source_url} ${item.content_sha256} ${item.platform} ${item.province} ${item.file_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function getFactCheckById(id: string): FactCheckItem | null {
  return factChecksStore.find((f) => f.id === id) || null;
}

/** Lo que espera revisión, para que nadie llene la memoria ni el archivo. Lo que envía la redacción no cuenta. */
const MAX_PENDING_CHECKS = 500;
const MAX_PENDING_IMAGE_CHARS = 40_000_000;

export function createFactCheck(input: {
  headline: string;
  claim_summary: string;
  media_kind: FactCheckMediaKind;
  platform: string;
  source_url: string;
  file_name: string | null;
  file_mime: string | null;
  file_size_bytes: number | null;
  content_sha256: string;
  image_preview_data_url: string | null;
  province: string;
  emergency_id: string | null;
  verdict: FactCheckVerdict;
  explanation: string;
  reference_sources: EmergencySourceRef[];
  ai_analysis: FactCheckAiAnalysis | null;
  submitted_by_name: string;
  can_publish_directly: boolean;
  actor_role: string;
}): FactCheckItem | 'full' | 'images_full' | 'not_saved' {
  if (!input.can_publish_directly) {
    const pending = factChecksStore.filter((f) => f.verdict === 'en_revision');
    if (pending.length >= MAX_PENDING_CHECKS) return 'full';
    const imageChars = pending.reduce((sum, f) => sum + (f.image_preview_data_url?.length ?? 0), 0);
    if (input.image_preview_data_url && imageChars + input.image_preview_data_url.length > MAX_PENDING_IMAGE_CHARS) return 'images_full';
  }
  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const folio = `VER-NOT-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const existingDuplicate = factChecksStore.find(
    (f) => f.content_sha256 === input.content_sha256
  );

  const effectiveVerdict: FactCheckVerdict = input.can_publish_directly
    ? input.verdict
    : 'en_revision';

  const record: FactCheckItem = {
    id: `fc_${crypto.randomBytes(6).toString('hex')}`,
    folio,
    headline: input.headline,
    claim_summary: input.claim_summary,
    media_kind: input.media_kind,
    platform: input.platform,
    source_url: input.source_url,
    file_name: input.file_name,
    file_mime: input.file_mime,
    file_size_bytes: input.file_size_bytes,
    content_sha256: input.content_sha256,
    image_preview_data_url: input.image_preview_data_url,
    province: input.province,
    emergency_id: input.emergency_id,
    verdict: effectiveVerdict,
    explanation: input.explanation,
    reference_sources: input.reference_sources,
    duplicate_of_folio: existingDuplicate ? existingDuplicate.folio : null,
    ai_analysis: input.ai_analysis,
    submitted_by_name: input.submitted_by_name,
    reviewed_by_role: input.can_publish_directly && effectiveVerdict !== 'en_revision' ? input.actor_role : null,
    published_at: input.can_publish_directly && effectiveVerdict !== 'en_revision' ? now : null,
    created_at: now,
    updated_at: now,
  };

  factChecksStore.unshift(record);
  if (!persistEditorialState()) {
    factChecksStore.shift();
    return 'not_saved';
  }
  return record;
}

export function reviewFactCheck(
  id: string,
  input: {
    verdict: FactCheckVerdict;
    explanation: string;
    reference_source?: EmergencySourceRef | null;
    actor_role: string;
  }
): FactCheckItem | null {
  const item = factChecksStore.find((f) => f.id === id);
  if (!item) return null;
  const now = new Date().toISOString();
  item.verdict = input.verdict;
  if (input.explanation.trim()) {
    item.explanation = input.explanation.trim().slice(0, 1200);
  }
  if (input.reference_source && input.reference_source.url) {
    item.reference_sources.push(input.reference_source);
  }
  item.reviewed_by_role = input.actor_role;
  item.published_at = input.verdict === 'en_revision' ? null : now;
  item.updated_at = now;
  persistEditorialState();
  return item;
}
