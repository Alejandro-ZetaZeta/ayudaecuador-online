import crypto from 'node:crypto';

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

const appsStore: PaquidermusAppRecord[] = [];

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function toPublic(record: PaquidermusAppRecord): PublicPaquidermusApp {
  const { token_hash: _omit, ...pub } = record;
  return pub;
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
}): { app: PublicPaquidermusApp; plaintext_token: string } {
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
  return { app: toPublic(record), plaintext_token: token.plaintext };
}

export function rotatePaquidermusAppToken(id: string): { app: PublicPaquidermusApp; plaintext_token: string } | null {
  const record = appsStore.find((a) => a.id === id);
  if (!record) return null;
  const token = generateOpaqueToken();
  record.token_prefix = token.prefix;
  record.token_hash = token.hash;
  record.status = 'active';
  return { app: toPublic(record), plaintext_token: token.plaintext };
}

export function revokePaquidermusApp(id: string): PublicPaquidermusApp | null {
  const record = appsStore.find((a) => a.id === id);
  if (!record) return null;
  record.status = 'revoked';
  return toPublic(record);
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
      record.last_used_at = new Date().toISOString();
      record.request_count += 1;
      return toPublic(record);
    }
  }
  return null;
}
