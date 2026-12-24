import crypto from 'node:crypto';
import { setAsideDiscarded } from './discardedRecords.ts';
import { loadPersisted, savePersisted } from './persistence.ts';

export type PaquidermusRole = 'reader' | 'contributor' | 'verifier' | 'admin';

export type PaquidermusScope =
  | 'read:centers'
  | 'read:lnd'
  | 'read:timeline'
  | 'write:reports'
  | 'write:extract'
  | 'a2a:research'
  | 'verify:sources';

export interface PaquidermusAppRecord {
  id: string;
  name: string;
  organization: string;
  namespace: string;
  role: PaquidermusRole;
  scopes: PaquidermusScope[];
  token_prefix: string;
  token_hash: string; // SHA-256 only — plaintext token is NEVER persisted
  status: 'active' | 'revoked';
  created_by_role: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  request_count: number;
  notes: string;
}

export interface PublicPaquidermusApp {
  id: string;
  name: string;
  organization: string;
  namespace: string;
  role: PaquidermusRole;
  scopes: PaquidermusScope[];
  token_prefix: string;
  status: 'active' | 'revoked';
  created_by_role: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  request_count: number;
  notes: string;
}

export const ROLE_DEFAULT_SCOPES: Record<PaquidermusRole, PaquidermusScope[]> = {
  reader: ['read:centers', 'read:lnd', 'read:timeline'],
  contributor: ['read:centers', 'read:lnd', 'read:timeline', 'write:reports', 'write:extract', 'a2a:research'],
  verifier: ['read:centers', 'read:lnd', 'read:timeline', 'write:reports', 'verify:sources', 'a2a:research'],
  admin: ['read:centers', 'read:lnd', 'read:timeline', 'write:reports', 'write:extract', 'a2a:research', 'verify:sources'],
};

const VALID_ROLES = new Set<PaquidermusRole>(['reader', 'contributor', 'verifier', 'admin']);
const VALID_SCOPES = new Set<PaquidermusScope>([
  'read:centers',
  'read:lnd',
  'read:timeline',
  'write:reports',
  'write:extract',
  'a2a:research',
  'verify:sources',
]);

const SNAPSHOT = 'paquidermus_apps';
const USAGE_SAVE_INTERVAL_MS = 60_000;
const USAGE_RETRY_MS = 5_000;

const appsStore: PaquidermusAppRecord[] = [];
/** Lo que no se reconoció al cargar. Debe quedar en una copia antes de volver a guardar. */
const discardedRows: unknown[] = [];
let nextUsageSaveAt = 0;

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** Un registro que no se reconoce por completo se descarta: corregirlo podría conceder acceso por error. */
function isValidRecord(raw: unknown): raw is PaquidermusAppRecord {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  const texts = [r.id, r.name, r.organization, r.namespace, r.token_prefix, r.created_by_role, r.notes];
  return (
    texts.every((t) => typeof t === 'string') &&
    r.id !== '' &&
    VALID_ROLES.has(r.role as PaquidermusRole) &&
    Array.isArray(r.scopes) &&
    r.scopes.length > 0 &&
    r.scopes.every((s) => VALID_SCOPES.has(s)) &&
    typeof r.token_hash === 'string' &&
    /^[0-9a-f]{64}$/.test(r.token_hash) &&
    (r.status === 'active' || r.status === 'revoked') &&
    isDate(r.created_at) &&
    isDate(r.expires_at) &&
    (r.last_used_at === null || isDate(r.last_used_at)) &&
    Number.isSafeInteger(r.request_count) &&
    (r.request_count as number) >= 0
  );
}

/** Solo los campos conocidos: lo que alguien agregue a mano en el archivo no se muestra ni se vuelve a guardar. */
function onlyKnownFields(r: PaquidermusAppRecord): PaquidermusAppRecord {
  return {
    id: r.id,
    name: r.name,
    organization: r.organization,
    namespace: r.namespace,
    role: r.role,
    scopes: [...r.scopes],
    token_prefix: r.token_prefix,
    token_hash: r.token_hash,
    status: r.status,
    created_by_role: r.created_by_role,
    created_at: r.created_at,
    expires_at: r.expires_at,
    last_used_at: r.last_used_at,
    request_count: r.request_count,
    notes: r.notes,
  };
}

function hydrateApps(): void {
  const saved = loadPersisted<unknown>(SNAPSHOT);
  if (saved === null) return;
  const rows = Array.isArray(saved) ? saved : [saved];
  for (const row of rows) {
    if (isValidRecord(row) && !appsStore.some((a) => a.id === row.id)) appsStore.push(onlyKnownFields(row));
    else discardedRows.push(row);
  }
  const discarded = discardedRows.length;
  if (discarded > 0) {
    console.error(
      `[persistencia] Apps de Paquidermus: ${discarded} registro(s) no válidos se ignoraron. ` +
        (keepDiscarded()
          ? `Hay una copia en ${SNAPSHOT}.descartados-*.json.`
          : 'No se pudo guardar una copia: no se escribirá encima hasta lograrlo.')
    );
  }
}

function keepDiscarded(): boolean {
  if (!setAsideDiscarded(SNAPSHOT, discardedRows)) return false;
  discardedRows.length = 0;
  return true;
}

hydrateApps();

function saveApps(): boolean {
  return keepDiscarded() && savePersisted<PaquidermusAppRecord[]>(SNAPSHOT, appsStore);
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function toPublic(record: PaquidermusAppRecord): PublicPaquidermusApp {
  const { token_hash: _omit, ...pub } = record;
  return { ...pub, scopes: [...pub.scopes] };
}

function generateOpaqueToken(): { plaintext: string; prefix: string; hash: string } {
  const secret = crypto.randomBytes(24).toString('base64url');
  const plaintext = `pq_aec_live_${secret}`;
  return {
    plaintext,
    prefix: plaintext.slice(0, 18) + '…',
    hash: hashToken(plaintext),
  };
}

export interface IssuedPaquidermusKey {
  app: PublicPaquidermusApp;
  plaintext_token: string;
}

export function listPaquidermusApps(): PublicPaquidermusApp[] {
  return appsStore.map(toPublic);
}

export function registerPaquidermusApp(input: {
  name: string;
  organization: string;
  namespace?: string;
  role: string;
  scopes?: string[];
  expiry_days?: number;
  notes?: string;
  created_by_role: string;
}): IssuedPaquidermusKey | 'not_saved' {
  const role: PaquidermusRole = VALID_ROLES.has(input.role as PaquidermusRole)
    ? (input.role as PaquidermusRole)
    : 'reader';
  const requestedScopes = Array.isArray(input.scopes)
    ? input.scopes.filter((s): s is PaquidermusScope => VALID_SCOPES.has(s as PaquidermusScope))
    : [];
  const scopes = requestedScopes.length > 0 ? Array.from(new Set(requestedScopes)) : ROLE_DEFAULT_SCOPES[role];

  const cleanNamespace = (input.namespace || 'ayudaecuador')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40) || 'ayudaecuador';

  const days = Math.max(7, Math.min(365, Number(input.expiry_days) || 90));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 86_400_000).toISOString();
  const token = generateOpaqueToken();

  const record: PaquidermusAppRecord = {
    id: `pqapp_${crypto.randomBytes(5).toString('hex')}`,
    name: input.name.trim().slice(0, 80),
    organization: input.organization.trim().slice(0, 80) || 'Independiente',
    namespace: cleanNamespace,
    role,
    scopes,
    token_prefix: token.prefix,
    token_hash: token.hash,
    status: 'active',
    created_by_role: input.created_by_role,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    last_used_at: null,
    request_count: 0,
    notes: (input.notes || '').trim().slice(0, 220),
  };

  appsStore.unshift(record);
  if (!saveApps()) {
    appsStore.shift();
    return 'not_saved';
  }
  return { app: toPublic(record), plaintext_token: token.plaintext };
}

export function rotatePaquidermusAppToken(id: string): IssuedPaquidermusKey | 'not_saved' | null {
  const record = appsStore.find((a) => a.id === id);
  if (!record) return null;
  const { token_prefix, token_hash, status } = record;
  const token = generateOpaqueToken();
  record.token_prefix = token.prefix;
  record.token_hash = token.hash;
  record.status = 'active';
  if (!saveApps()) {
    Object.assign(record, { token_prefix, token_hash, status });
    return 'not_saved';
  }
  return { app: toPublic(record), plaintext_token: token.plaintext };
}

/** El acceso se corta aunque falle el guardado; `saved: false` avisa que hay que repetirlo. */
export function revokePaquidermusApp(id: string): { app: PublicPaquidermusApp; saved: boolean } | null {
  const record = appsStore.find((a) => a.id === id);
  if (!record) return null;
  record.status = 'revoked';
  return { app: toPublic(record), saved: saveApps() };
}

export function verifyPaquidermusBearerToken(authHeader?: string | null): PublicPaquidermusApp | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const raw = authHeader.slice('Bearer '.length).trim();
  if (!raw.startsWith('pq_aec_live_')) return null;

  const incomingHash = hashToken(raw);
  const incomingBuf = Buffer.from(incomingHash, 'hex');

  for (const record of appsStore) {
    if (record.status !== 'active') continue;
    if (Date.now() > new Date(record.expires_at).getTime()) continue;
    const storedBuf = Buffer.from(record.token_hash, 'hex');
    if (storedBuf.length === incomingBuf.length && crypto.timingSafeEqual(storedBuf, incomingBuf)) {
      const firstUse = record.last_used_at === null;
      record.last_used_at = new Date().toISOString();
      record.request_count += 1;
      // El uso es informativo: se guarda como máximo una vez por minuto y su fallo no rechaza la clave.
      // Si falla, se reintenta a los pocos segundos y no en cada petición, para no insistir sobre un disco lleno.
      if (firstUse || Date.now() >= nextUsageSaveAt) {
        nextUsageSaveAt = Date.now() + (saveApps() ? USAGE_SAVE_INTERVAL_MS : USAGE_RETRY_MS);
      }
      return toPublic(record);
    }
  }
  return null;
}
