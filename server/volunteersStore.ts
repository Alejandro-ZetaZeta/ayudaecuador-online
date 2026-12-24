import crypto from 'node:crypto';
import { listSources } from './sourcesStore.ts';
import type { ConsentRecord } from './consent.ts';
import { loadPersisted, savePersisted } from './persistence.ts';

export type VolunteerSkill =
  | 'logistica'
  | 'primeros_auxilios'
  | 'rescate'
  | 'transporte'
  | 'soporte_ti'
  | 'comunicacion'
  | 'verificacion'
  | 'veterinaria'
  | 'salud_mental'
  | 'cocina_albergue';

export type VolunteerAvailability = 'inmediata' | 'fines_de_semana' | 'turnos_nocturnos' | 'remoto';

export type ActivityCategory =
  | 'entrega_insumos'
  | 'registro_centro'
  | 'apoyo_medico'
  | 'rescate_apoyo'
  | 'verificacion_campo'
  | 'soporte_tecnico'
  | 'traslado'
  | 'tarea_equipo_voluntario'
  | 'otro';

export type ActivitySyncStatus = 'pendiente_verificacion' | 'verificado' | 'rechazado';

export type WorkerKind = 'humano_en_sitio' | 'movil_pwa' | 'pc_cliente' | 'bot_verificado';

export type VolunteerReviewStatus = 'pendiente' | 'aprobado' | 'rechazado';

export interface VolunteerRecordInternal {
  id: string;
  code: string;
  idempotency_key: string | null;
  full_name: string;
  public_display_name: string;
  province: string;
  canton: string;
  skills: VolunteerSkill[];
  availability: VolunteerAvailability;
  organization: string;
  private_contact: string;
  registered_at: string;
  offline_created_at: string | null;
  /** Sin este dato (inscripciones antiguas) cuenta como pendiente: nadie la revisó. */
  review_status?: VolunteerReviewStatus;
  reviewed_by_role?: string;
  reviewed_at?: string;
  consent?: ConsentRecord;
}

export interface PublicVolunteerProfile {
  id: string;
  code: string;
  display_name: string;
  province: string;
  canton: string;
  skills: VolunteerSkill[];
  availability: VolunteerAvailability;
  organization: string;
  registered_at: string;
  verified_hours: number;
  activities_count: number;
  review_status: VolunteerReviewStatus;
}

/**
 * Signed, hash-chained attribution record inspired by Sealbound sealed receipts.
 * Guarantees who registered an activity first, from what device kind, and detects
 * tampering or duplicate credit claims across mobile and volunteer PC clients.
 */
export interface VolunteerActivityRecord {
  id: string;
  folio: string;
  chain_index: number;
  idempotency_key: string | null;
  volunteer_code: string;
  volunteer_display_name: string;
  worker_kind: WorkerKind;
  worker_device_id: string | null;
  province: string;
  center_slug: string | null;
  category: ActivityCategory;
  summary: string;
  hours: number;
  status: ActivitySyncStatus;
  evidence_sha256: string | null;
  content_fingerprint: string;
  possible_duplicate_of_folio: string | null;
  prev_receipt_hash: string;
  receipt_hash: string;
  receipt_hmac: string;
  source_mode: 'online' | 'offline_sync';
  client_created_at: string;
  synced_at: string;
  verified_by_role: string | null;
  verified_note: string | null;
}

export interface WorkerMicroTask {
  task_id: string;
  kind: 'verificar_fuente_cuarentena' | 'extraer_texto_publico' | 'detectar_duplicado' | 'validar_horarios';
  title: string;
  description: string;
  province: string;
  target_ref: string;
  estimated_minutes: number;
  status: 'disponible' | 'asignada' | 'enviada_revision';
  claimed_by_code: string | null;
  claimed_at: string | null;
  submitted_folio: string | null;
  result_sha256: string | null;
}

export const VOLUNTEER_SKILLS: Array<{ id: VolunteerSkill; label: string }> = [
  { id: 'logistica', label: 'Logística y acopio' },
  { id: 'primeros_auxilios', label: 'Primeros auxilios' },
  { id: 'rescate', label: 'Rescate y campo' },
  { id: 'transporte', label: 'Transporte / 4x4' },
  { id: 'soporte_ti', label: 'Soporte técnico / datos' },
  { id: 'comunicacion', label: 'Radio / comunicación' },
  { id: 'verificacion', label: 'Verificación de fuentes' },
  { id: 'veterinaria', label: 'Atención veterinaria' },
  { id: 'salud_mental', label: 'Acompañamiento psicosocial' },
  { id: 'cocina_albergue', label: 'Cocina y albergues' },
];

export const ACTIVITY_CATEGORIES: Array<{ id: ActivityCategory; label: string }> = [
  { id: 'entrega_insumos', label: 'Entrega de insumos' },
  { id: 'registro_centro', label: 'Actualización de centro' },
  { id: 'apoyo_medico', label: 'Apoyo médico / triaje' },
  { id: 'rescate_apoyo', label: 'Apoyo a brigada de rescate' },
  { id: 'verificacion_campo', label: 'Verificación en terreno' },
  { id: 'soporte_tecnico', label: 'Soporte TI / mapas / RSS' },
  { id: 'tarea_equipo_voluntario', label: 'Aporte con PC o móvil (verificación)' },
  { id: 'traslado', label: 'Traslado de carga' },
  { id: 'otro', label: 'Otra actividad' },
];

const VALID_SKILLS = new Set<VolunteerSkill>(VOLUNTEER_SKILLS.map((s) => s.id));
const VALID_AVAIL = new Set<VolunteerAvailability>([
  'inmediata',
  'fines_de_semana',
  'turnos_nocturnos',
  'remoto',
]);
const VALID_ACT_CATS = new Set<ActivityCategory>(ACTIVITY_CATEGORIES.map((c) => c.id));
const VALID_WORKER_KINDS = new Set<WorkerKind>([
  'humano_en_sitio',
  'movil_pwa',
  'pc_cliente',
  'bot_verificado',
]);
const VALID_ACTIVITY_STATUSES = new Set<ActivitySyncStatus>([
  'pendiente_verificacion',
  'verificado',
  'rechazado',
]);
const VALID_TASK_STATUSES = new Set<WorkerMicroTask['status']>([
  'disponible',
  'asignada',
  'enviada_revision',
]);

// Server-only signing key (falls back to in-memory random bytes when env var is unset)
const RECEIPT_SIGNING_KEY =
  process.env.RECEIPT_SIGNING_KEY?.trim() || crypto.randomBytes(32).toString('hex');
const GENESIS_HASH = '0'.repeat(64);

// El contacto privado del voluntario no se guarda en claro en el snapshot.
// Usa la misma derivación que donationsStore para que LOPDP_HMAC_KEY sea la
// clave de cifrado en reposo en producción.
const VOLUNTEER_CONTACT_ENC_PREFIX = 'enc:v1:';
const volunteerKey = (raw: string) => crypto.createHash('sha256').update(raw).digest();
const DEFAULT_CONTACT_KEY = 'ephemeral-dev-donations-key';
const VOLUNTEER_CONTACT_KEY = volunteerKey(process.env.LOPDP_HMAC_KEY?.trim() || DEFAULT_CONTACT_KEY);
// Al poner o cambiar LOPDP_HMAC_KEY, lo guardado antes se sigue leyendo y se vuelve a cifrar con la nueva.
const VOLUNTEER_READ_KEYS = [
  VOLUNTEER_CONTACT_KEY,
  ...(process.env.LOPDP_HMAC_KEY_ANTERIOR ?? '').split(',').map((k) => k.trim()).filter(Boolean).map(volunteerKey),
  volunteerKey(DEFAULT_CONTACT_KEY),
];

function encryptVolunteerContact(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VOLUNTEER_CONTACT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VOLUNTEER_CONTACT_ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptVolunteerContact(stored: string): string {
  if (!stored) return '';
  // Compatibilidad con snapshots antiguos que guardaban el contacto en claro.
  if (!stored.startsWith(VOLUNTEER_CONTACT_ENC_PREFIX)) return stored;
  const [iv, tag, data] = stored.slice(VOLUNTEER_CONTACT_ENC_PREFIX.length).split(':').map((hex) => Buffer.from(hex, 'hex'));
  for (const key of iv && tag && data ? VOLUNTEER_READ_KEYS : []) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      // Se prueba la siguiente clave.
    }
  }
  console.error('[voluntarios] No se pudo descifrar un contacto privado; se omite.');
  return '';
}

// Intentionally starts clean with zero invented volunteers or fake activity logs.
const volunteersStore: VolunteerRecordInternal[] = [];
const activitiesStore: VolunteerActivityRecord[] = [];

type WorkerTaskState = {
  status: WorkerMicroTask['status'];
  claimed_by_code: string | null;
  claimed_at: string | null;
  submitted_folio: string | null;
  result_sha256: string | null;
};

const workerTasksState = new Map<string, WorkerTaskState>();

interface VolunteersPersistedState {
  volunteers: VolunteerRecordInternal[];
  activities: VolunteerActivityRecord[];
  worker_tasks: Array<[string, WorkerTaskState]>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isValidVolunteerShape(raw: unknown): raw is VolunteerRecordInternal {
  if (!isPlainObject(raw)) return false;
  return (
    typeof raw.id === 'string' &&
    raw.id.length > 0 &&
    typeof raw.code === 'string' &&
    raw.code.length > 0 &&
    isStringOrNull(raw.idempotency_key) &&
    typeof raw.full_name === 'string' &&
    typeof raw.public_display_name === 'string' &&
    typeof raw.province === 'string' &&
    typeof raw.canton === 'string' &&
    Array.isArray(raw.skills) &&
    raw.skills.every((skill) => typeof skill === 'string') &&
    typeof raw.availability === 'string' &&
    VALID_AVAIL.has(raw.availability as VolunteerAvailability) &&
    typeof raw.organization === 'string' &&
    typeof raw.private_contact === 'string' &&
    typeof raw.registered_at === 'string' &&
    isStringOrNull(raw.offline_created_at)
  );
}

function isValidActivityShape(raw: unknown): raw is VolunteerActivityRecord {
  if (!isPlainObject(raw)) return false;
  return (
    typeof raw.id === 'string' &&
    raw.id.length > 0 &&
    typeof raw.folio === 'string' &&
    raw.folio.length > 0 &&
    typeof raw.chain_index === 'number' &&
    Number.isInteger(raw.chain_index) &&
    raw.chain_index >= 1 &&
    isStringOrNull(raw.idempotency_key) &&
    typeof raw.volunteer_code === 'string' &&
    typeof raw.volunteer_display_name === 'string' &&
    typeof raw.worker_kind === 'string' &&
    VALID_WORKER_KINDS.has(raw.worker_kind as WorkerKind) &&
    isStringOrNull(raw.worker_device_id) &&
    typeof raw.province === 'string' &&
    isStringOrNull(raw.center_slug) &&
    typeof raw.category === 'string' &&
    VALID_ACT_CATS.has(raw.category as ActivityCategory) &&
    typeof raw.summary === 'string' &&
    typeof raw.hours === 'number' &&
    Number.isFinite(raw.hours) &&
    typeof raw.status === 'string' &&
    VALID_ACTIVITY_STATUSES.has(raw.status as ActivitySyncStatus) &&
    isStringOrNull(raw.evidence_sha256) &&
    typeof raw.content_fingerprint === 'string' &&
    isStringOrNull(raw.possible_duplicate_of_folio) &&
    typeof raw.prev_receipt_hash === 'string' &&
    typeof raw.receipt_hash === 'string' &&
    typeof raw.receipt_hmac === 'string' &&
    (raw.source_mode === 'online' || raw.source_mode === 'offline_sync') &&
    typeof raw.client_created_at === 'string' &&
    typeof raw.synced_at === 'string' &&
    isStringOrNull(raw.verified_by_role) &&
    isStringOrNull(raw.verified_note)
  );
}

function isValidWorkerTaskStateShape(raw: unknown): raw is WorkerTaskState {
  if (!isPlainObject(raw)) return false;
  return (
    typeof raw.status === 'string' &&
    VALID_TASK_STATUSES.has(raw.status as WorkerMicroTask['status']) &&
    isStringOrNull(raw.claimed_by_code) &&
    isStringOrNull(raw.claimed_at) &&
    isStringOrNull(raw.submitted_folio) &&
    isStringOrNull(raw.result_sha256)
  );
}

function persistVolunteersState(): void {
  const volunteersForDisk = volunteersStore.map((volunteer) => ({
    ...volunteer,
    private_contact: encryptVolunteerContact(volunteer.private_contact),
  }));
  savePersisted<VolunteersPersistedState>('volunteers', {
    volunteers: volunteersForDisk,
    activities: activitiesStore,
    worker_tasks: Array.from(workerTasksState.entries()),
  });
}

const savedVolunteersState = loadPersisted<VolunteersPersistedState>('volunteers');
if (isPlainObject(savedVolunteersState)) {
  if (Array.isArray(savedVolunteersState.volunteers)) {
    const seenIds = new Set<string>();
    const seenCodes = new Set<string>();
    for (const raw of savedVolunteersState.volunteers) {
      if (!isValidVolunteerShape(raw)) continue;
      if (seenIds.has(raw.id) || seenCodes.has(raw.code)) continue;
      seenIds.add(raw.id);
      seenCodes.add(raw.code);
      volunteersStore.push({
        ...raw,
        private_contact: decryptVolunteerContact(raw.private_contact),
      });
    }
  }
  if (Array.isArray(savedVolunteersState.activities)) {
    const seenIds = new Set<string>();
    const seenFolios = new Set<string>();
    for (const raw of savedVolunteersState.activities) {
      if (!isValidActivityShape(raw)) continue;
      if (seenIds.has(raw.id) || seenFolios.has(raw.folio)) continue;
      seenIds.add(raw.id);
      seenFolios.add(raw.folio);
      activitiesStore.push(raw);
    }
  }
  if (Array.isArray(savedVolunteersState.worker_tasks)) {
    for (const entry of savedVolunteersState.worker_tasks) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [taskId, state] = entry;
      if (typeof taskId !== 'string' || !taskId) continue;
      if (!isValidWorkerTaskStateShape(state)) continue;
      if (!workerTasksState.has(taskId)) workerTasksState.set(taskId, state);
    }
  }
}

function toPublicDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Voluntario';
  if (parts.length === 1) return parts[0].slice(0, 32);
  return `${parts[0].slice(0, 24)} ${parts[1][0].toUpperCase()}.`;
}

function normalizeDeviceId(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 48);
  return clean.length >= 4 ? clean : null;
}

function computeContentFingerprint(input: {
  province: string;
  center_slug: string | null;
  category: ActivityCategory;
  summary: string;
}): string {
  const normSummary = input.summary
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const payload = `${input.province.toLowerCase()}|${(input.center_slug || '').toLowerCase()}|${input.category}|${normSummary}`;
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex').slice(0, 24);
}

function computeReceiptHashes(input: {
  chain_index: number;
  folio: string;
  volunteer_code: string;
  worker_kind: WorkerKind;
  worker_device_id: string | null;
  province: string;
  center_slug: string | null;
  category: ActivityCategory;
  summary: string;
  hours: number;
  evidence_sha256: string | null;
  content_fingerprint: string;
  client_created_at: string;
  synced_at: string;
  prev_receipt_hash: string;
}): { receipt_hash: string; receipt_hmac: string } {
  const canonical = [
    input.chain_index,
    input.folio,
    input.volunteer_code,
    input.worker_kind,
    input.worker_device_id || 'none',
    input.province,
    input.center_slug || 'none',
    input.category,
    input.hours.toFixed(2),
    input.evidence_sha256 || 'none',
    input.content_fingerprint,
    input.client_created_at,
    input.synced_at,
    input.prev_receipt_hash,
    input.summary,
  ].join('|');

  const receipt_hash = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  const receipt_hmac = crypto
    .createHmac('sha256', RECEIPT_SIGNING_KEY)
    .update(receipt_hash, 'utf8')
    .digest('hex');
  return { receipt_hash, receipt_hmac };
}

export function isValidAvailability(raw: unknown): raw is VolunteerAvailability {
  return VALID_AVAIL.has(String(raw || '') as VolunteerAvailability);
}

export function isValidActivityCategory(raw: unknown): raw is ActivityCategory {
  return VALID_ACT_CATS.has(String(raw || '') as ActivityCategory);
}

export function isValidWorkerKind(raw: unknown): raw is WorkerKind {
  return VALID_WORKER_KINDS.has(String(raw || '') as WorkerKind);
}

export function registerVolunteer(input: {
  full_name: string;
  province: string;
  canton: string;
  skills: string[];
  availability: VolunteerAvailability;
  organization: string;
  private_contact: string;
  idempotency_key?: string | null;
  offline_created_at?: string | null;
  consent?: ConsentRecord;
}): { volunteer: PublicVolunteerProfile; deduplicated: boolean } {
  const key = input.idempotency_key?.trim() || null;
  if (key) {
    const existing = volunteersStore.find((v) => v.idempotency_key === key);
    if (existing) {
      return { volunteer: toPublicProfile(existing), deduplicated: true };
    }
  }

  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const code = `VOL-EC-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const cleanSkills = input.skills
    .map((s) => String(s).trim() as VolunteerSkill)
    .filter((s) => VALID_SKILLS.has(s));

  const record: VolunteerRecordInternal = {
    id: `vol_${crypto.randomBytes(6).toString('hex')}`,
    code,
    idempotency_key: key,
    full_name: input.full_name.trim().slice(0, 120),
    public_display_name: toPublicDisplayName(input.full_name),
    province: input.province.trim().slice(0, 80),
    canton: input.canton.trim().slice(0, 80),
    skills: cleanSkills.length > 0 ? cleanSkills : ['logistica'],
    availability: input.availability,
    organization: input.organization.trim().slice(0, 100) || 'Independiente',
    private_contact: input.private_contact.trim().slice(0, 120),
    registered_at: now,
    offline_created_at: input.offline_created_at?.trim().slice(0, 40) || null,
    review_status: 'pendiente',
    consent: input.consent,
  };

  volunteersStore.unshift(record);
  persistVolunteersState();
  return { volunteer: toPublicProfile(record), deduplicated: false };
}

function toPublicProfile(v: VolunteerRecordInternal): PublicVolunteerProfile {
  const ownActs = activitiesStore.filter((a) => a.volunteer_code === v.code);
  const verifiedHours = ownActs
    .filter((a) => a.status === 'verificado')
    .reduce((sum, a) => sum + a.hours, 0);

  return {
    id: v.id,
    code: v.code,
    display_name: v.public_display_name,
    province: v.province,
    canton: v.canton,
    skills: v.skills,
    availability: v.availability,
    organization: v.organization,
    registered_at: v.registered_at,
    verified_hours: Math.round(verifiedHours * 10) / 10,
    activities_count: ownActs.length,
    review_status: v.review_status ?? 'pendiente',
  };
}

export function reviewVolunteer(id: string, status: 'aprobado' | 'rechazado', actorRole: string): PublicVolunteerProfile | null {
  const found = volunteersStore.find((v) => v.id === id);
  if (!found) return null;
  found.review_status = status;
  found.reviewed_by_role = actorRole;
  found.reviewed_at = new Date().toISOString();
  persistVolunteersState();
  return toPublicProfile(found);
}

export function listPublicVolunteers(filters?: {
  province?: string;
  skill?: string;
  /** El equipo ve también las inscripciones sin revisar y las rechazadas. */
  team?: boolean;
}): PublicVolunteerProfile[] {
  const prov = (filters?.province || '').trim().toLowerCase();
  const skill = (filters?.skill || '').trim();
  return volunteersStore
    .filter((v) => {
      if (prov && v.province.toLowerCase() !== prov) return false;
      if (skill && !v.skills.includes(skill as VolunteerSkill)) return false;
      if (!filters?.team && v.review_status !== 'aprobado') return false;
      return true;
    })
    .map(toPublicProfile);
}

export function logVolunteerActivity(input: {
  volunteer_code: string;
  volunteer_display_name?: string;
  worker_kind?: WorkerKind;
  worker_device_id?: string | null;
  province: string;
  center_slug?: string | null;
  category: ActivityCategory;
  summary: string;
  hours: number;
  evidence_sha256?: string | null;
  source_mode: 'online' | 'offline_sync';
  idempotency_key?: string | null;
  client_created_at?: string | null;
}): { activity: VolunteerActivityRecord; deduplicated: boolean } {
  const key = input.idempotency_key?.trim() || null;
  if (key) {
    const existing = activitiesStore.find((a) => a.idempotency_key === key);
    if (existing) {
      return { activity: existing, deduplicated: true };
    }
  }

  const matchedVol = volunteersStore.find(
    (v) => v.code.toUpperCase() === input.volunteer_code.trim().toUpperCase()
  );
  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const folio = `ACT-EC-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const cleanHours = Number.isFinite(input.hours)
    ? Math.max(0.25, Math.min(24, Math.round(input.hours * 4) / 4))
    : 1;

  const cleanHash =
    input.evidence_sha256 && /^[a-f0-9]{16,64}$/i.test(input.evidence_sha256.trim())
      ? input.evidence_sha256.trim().toLowerCase()
      : null;

  const cleanProvince = input.province.trim().slice(0, 80);
  const cleanCenterSlug = input.center_slug?.trim().slice(0, 80) || null;
  const cleanSummary = input.summary.trim().slice(0, 600);
  const cleanWorkerKind: WorkerKind = input.worker_kind && isValidWorkerKind(input.worker_kind)
    ? input.worker_kind
    : input.source_mode === 'offline_sync'
      ? 'movil_pwa'
      : 'humano_en_sitio';
  const cleanDeviceId = normalizeDeviceId(input.worker_device_id);
  const cleanClientCreatedAt = input.client_created_at?.trim().slice(0, 40) || now;
  const cleanVolCode = matchedVol
    ? matchedVol.code
    : input.volunteer_code.trim().toUpperCase().slice(0, 24);

  const fingerprint = computeContentFingerprint({
    province: cleanProvince,
    center_slug: cleanCenterSlug,
    category: input.category,
    summary: cleanSummary,
  });

  // Anti-credit-theft check: flag earliest original author if identical work or evidence is resubmitted
  const earliestMatch = [...activitiesStore]
    .reverse()
    .find(
      (a) =>
        a.content_fingerprint === fingerprint ||
        (cleanHash && a.evidence_sha256 && a.evidence_sha256 === cleanHash)
    );

  const latest = activitiesStore[0];
  const chainIndex = latest ? latest.chain_index + 1 : 1;
  const prevHash = latest ? latest.receipt_hash : GENESIS_HASH;

  const { receipt_hash, receipt_hmac } = computeReceiptHashes({
    chain_index: chainIndex,
    folio,
    volunteer_code: cleanVolCode,
    worker_kind: cleanWorkerKind,
    worker_device_id: cleanDeviceId,
    province: cleanProvince,
    center_slug: cleanCenterSlug,
    category: input.category,
    summary: cleanSummary,
    hours: cleanHours,
    evidence_sha256: cleanHash,
    content_fingerprint: fingerprint,
    client_created_at: cleanClientCreatedAt,
    synced_at: now,
    prev_receipt_hash: prevHash,
  });

  const record: VolunteerActivityRecord = {
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    folio,
    chain_index: chainIndex,
    idempotency_key: key,
    volunteer_code: cleanVolCode,
    volunteer_display_name: matchedVol
      ? matchedVol.public_display_name
      : toPublicDisplayName(input.volunteer_display_name || 'Voluntario'),
    worker_kind: cleanWorkerKind,
    worker_device_id: cleanDeviceId,
    province: cleanProvince,
    center_slug: cleanCenterSlug,
    category: input.category,
    summary: cleanSummary,
    hours: cleanHours,
    status: 'pendiente_verificacion',
    evidence_sha256: cleanHash,
    content_fingerprint: fingerprint,
    possible_duplicate_of_folio: earliestMatch?.folio || null,
    prev_receipt_hash: prevHash,
    receipt_hash,
    receipt_hmac,
    source_mode: input.source_mode,
    client_created_at: cleanClientCreatedAt,
    synced_at: now,
    verified_by_role: null,
    verified_note: null,
  };

  activitiesStore.unshift(record);
  persistVolunteersState();
  return { activity: record, deduplicated: false };
}

/** La clave de reintento es como una contraseña: con ella se vuelve a leer el registro. No sale en ninguna respuesta. */
export function toPublicActivity(activity: VolunteerActivityRecord, team: boolean): VolunteerActivityRecord {
  const clean = { ...activity, idempotency_key: null };
  // El folio se puede adivinar: el texto sin revisar solo lo ve el equipo.
  return team || activity.status === 'verificado'
    ? clean
    : { ...clean, summary: '', volunteer_display_name: 'Por validar', verified_note: null };
}

export function listPublicActivities(filters?: {
  province?: string;
  status?: string;
  volunteer_code?: string;
}): VolunteerActivityRecord[] {
  const prov = (filters?.province || '').trim().toLowerCase();
  const status = (filters?.status || '').trim();
  const vCode = (filters?.volunteer_code || '').trim().toUpperCase();

  return activitiesStore.filter((a) => {
    if (prov && a.province.toLowerCase() !== prov) return false;
    if (status && a.status !== status) return false;
    if (vCode && a.volunteer_code.toUpperCase() !== vCode) return false;
    return true;
  });
}

export function getActivityReceipt(folioOrId: string): {
  activity: VolunteerActivityRecord;
  chain_verified: boolean;
  hmac_verified: boolean;
  attribution_notice: string;
} | null {
  const clean = folioOrId.trim().toUpperCase();
  const act = activitiesStore.find(
    (a) => a.folio.toUpperCase() === clean || a.id.toUpperCase() === clean
  );
  if (!act) return null;

  const expected = computeReceiptHashes({
    chain_index: act.chain_index,
    folio: act.folio,
    volunteer_code: act.volunteer_code,
    worker_kind: act.worker_kind,
    worker_device_id: act.worker_device_id,
    province: act.province,
    center_slug: act.center_slug,
    category: act.category,
    summary: act.summary,
    hours: act.hours,
    evidence_sha256: act.evidence_sha256,
    content_fingerprint: act.content_fingerprint,
    client_created_at: act.client_created_at,
    synced_at: act.synced_at,
    prev_receipt_hash: act.prev_receipt_hash,
  });

  const chainVerified = expected.receipt_hash === act.receipt_hash;
  const hmacVerified = crypto.timingSafeEqual(
    Buffer.from(expected.receipt_hmac, 'hex'),
    Buffer.from(act.receipt_hmac, 'hex')
  );

  return {
    activity: act,
    chain_verified: chainVerified,
    hmac_verified: hmacVerified,
    attribution_notice: act.possible_duplicate_of_folio
      ? `Posible duplicado detectado: la autoría original corresponde al folio ${act.possible_duplicate_of_folio}.`
      : `Recibo sellado #${act.chain_index} a nombre de ${act.volunteer_code} (${act.worker_kind}).`,
  };
}

export function verifyActivityChain(): {
  valid: boolean;
  total_records: number;
  broken_at_folio: string | null;
  head_hash: string;
  checked_at: string;
} {
  const chronological = [...activitiesStore].reverse();
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < chronological.length; i += 1) {
    const act = chronological[i];
    if (act.chain_index !== i + 1 || act.prev_receipt_hash !== prevHash) {
      return {
        valid: false,
        total_records: chronological.length,
        broken_at_folio: act.folio,
        head_hash: prevHash,
        checked_at: new Date().toISOString(),
      };
    }
    const expected = computeReceiptHashes({
      chain_index: act.chain_index,
      folio: act.folio,
      volunteer_code: act.volunteer_code,
      worker_kind: act.worker_kind,
      worker_device_id: act.worker_device_id,
      province: act.province,
      center_slug: act.center_slug,
      category: act.category,
      summary: act.summary,
      hours: act.hours,
      evidence_sha256: act.evidence_sha256,
      content_fingerprint: act.content_fingerprint,
      client_created_at: act.client_created_at,
      synced_at: act.synced_at,
      prev_receipt_hash: act.prev_receipt_hash,
    });
    if (expected.receipt_hash !== act.receipt_hash || expected.receipt_hmac !== act.receipt_hmac) {
      return {
        valid: false,
        total_records: chronological.length,
        broken_at_folio: act.folio,
        head_hash: prevHash,
        checked_at: new Date().toISOString(),
      };
    }
    prevHash = act.receipt_hash;
  }

  return {
    valid: true,
    total_records: chronological.length,
    broken_at_folio: null,
    head_hash: prevHash,
    checked_at: new Date().toISOString(),
  };
}

export function verifyVolunteerActivity(
  id: string,
  status: 'verificado' | 'rechazado',
  actorRole: string,
  note?: string
): VolunteerActivityRecord | null {
  const act = activitiesStore.find((a) => a.id === id);
  if (!act) return null;
  act.status = status;
  act.verified_by_role = actorRole;
  act.verified_note = note?.trim().slice(0, 240) || null;
  persistVolunteersState();
  return act;
}

export function getVolunteerSummaryStats(): {
  total_volunteers: number;
  total_activities: number;
  verified_hours: number;
  provinces_covered: number;
  flagged_duplicates: number;
  chain_head_hash: string;
} {
  const verifiedHours = activitiesStore
    .filter((a) => a.status === 'verificado')
    .reduce((sum, a) => sum + a.hours, 0);
  const provinces = new Set(volunteersStore.map((v) => v.province));
  const flaggedDuplicates = activitiesStore.filter((a) => Boolean(a.possible_duplicate_of_folio)).length;
  return {
    total_volunteers: volunteersStore.length,
    total_activities: activitiesStore.length,
    verified_hours: Math.round(verifiedHours * 10) / 10,
    provinces_covered: provinces.size,
    flagged_duplicates: flaggedDuplicates,
    chain_head_hash: activitiesStore[0]?.receipt_hash || GENESIS_HASH,
  };
}

/**
 * Generates real micro-tasks from quarantined sources (never fabricated)
 * so volunteer PCs and mobile PWA clients can contribute verification compute.
 */
export function listWorkerTasks(): WorkerMicroTask[] {
  const quarantined = listSources({ status: 'cuarentena_no_verificada' }).slice(0, 6);
  const duplicates = listSources({ status: 'duplicado_posible' }).slice(0, 2);

  const tasks: WorkerMicroTask[] = [];

  for (const s of quarantined) {
    const taskId = `TASK-SRC-${s.code}`;
    const state = workerTasksState.get(taskId);
    tasks.push({
      task_id: taskId,
      kind: s.priority_flag === 'critica_salud_vial' ? 'verificar_fuente_cuarentena' : 'extraer_texto_publico',
      title: `Contrastar fuente: ${s.title}`,
      description: `Revisa si existe enlace oficial .gob.ec, horario o dirección verificable para "${s.issuer_name}". No publica automáticamente: pasa a revisión editorial.`,
      province: s.province,
      target_ref: s.code,
      estimated_minutes: 3,
      status: state?.status || 'disponible',
      claimed_by_code: state?.claimed_by_code || null,
      claimed_at: state?.claimed_at || null,
      submitted_folio: state?.submitted_folio || null,
      result_sha256: state?.result_sha256 || null,
    });
  }

  for (const d of duplicates) {
    const taskId = `TASK-DUP-${d.code}`;
    const state = workerTasksState.get(taskId);
    tasks.push({
      task_id: taskId,
      kind: 'detectar_duplicado',
      title: `Confirmar duplicado: ${d.code}`,
      description: `Compara ${d.code} contra ${d.duplicate_of_code || 'otras fuentes de la misma provincia'} y documenta si se trata del mismo punto de acopio.`,
      province: d.province,
      target_ref: d.code,
      estimated_minutes: 2,
      status: state?.status || 'disponible',
      claimed_by_code: state?.claimed_by_code || null,
      claimed_at: state?.claimed_at || null,
      submitted_folio: state?.submitted_folio || null,
      result_sha256: state?.result_sha256 || null,
    });
  }

  return tasks;
}

export function claimWorkerTask(taskId: string, volunteerCode: string): WorkerMicroTask | null {
  const tasks = listWorkerTasks();
  const task = tasks.find((t) => t.task_id === taskId);
  if (!task) return null;

  const cleanCode = volunteerCode.trim().toUpperCase().slice(0, 24);
  if (!cleanCode) return null;

  workerTasksState.set(taskId, {
    status: 'asignada',
    claimed_by_code: cleanCode,
    claimed_at: new Date().toISOString(),
    submitted_folio: task.submitted_folio,
    result_sha256: task.result_sha256,
  });
  persistVolunteersState();

  return listWorkerTasks().find((t) => t.task_id === taskId) || null;
}

export function submitWorkerTaskResult(input: {
  task_id: string;
  volunteer_code: string;
  worker_kind: WorkerKind;
  worker_device_id?: string | null;
  finding_summary: string;
  evidence_url?: string | null;
  evidence_sha256?: string | null;
  idempotency_key?: string | null;
}): { task: WorkerMicroTask; activity: VolunteerActivityRecord; deduplicated: boolean } | null {
  const task = listWorkerTasks().find((t) => t.task_id === input.task_id);
  if (!task) return null;

  const computedHash =
    input.evidence_sha256 && /^[a-f0-9]{16,64}$/i.test(input.evidence_sha256.trim())
      ? input.evidence_sha256.trim().toLowerCase()
      : crypto
          .createHash('sha256')
          .update(`${task.task_id}|${input.finding_summary}|${input.evidence_url || ''}`, 'utf8')
          .digest('hex');

  const summaryPrefix = `[${task.task_id}] `;
  const fullSummary = `${summaryPrefix}${input.finding_summary.trim()}${
    input.evidence_url ? ` (ref: ${input.evidence_url.trim().slice(0, 180)})` : ''
  }`;

  const { activity, deduplicated } = logVolunteerActivity({
    volunteer_code: input.volunteer_code,
    worker_kind: input.worker_kind,
    worker_device_id: input.worker_device_id,
    province: task.province,
    center_slug: null,
    category: 'tarea_equipo_voluntario',
    summary: fullSummary,
    hours: Math.max(0.25, task.estimated_minutes / 60),
    evidence_sha256: computedHash,
    source_mode: 'online',
    idempotency_key: input.idempotency_key || `worker-${task.task_id}-${input.volunteer_code.toUpperCase()}`,
  });

  workerTasksState.set(task.task_id, {
    status: 'enviada_revision',
    claimed_by_code: input.volunteer_code.trim().toUpperCase().slice(0, 24),
    claimed_at: task.claimed_at || new Date().toISOString(),
    submitted_folio: activity.folio,
    result_sha256: computedHash,
  });
  persistVolunteersState();

  return {
    task: listWorkerTasks().find((t) => t.task_id === task.task_id) || task,
    activity,
    deduplicated,
  };
}
