import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export type ActorRole =
  | 'public'
  | 'field_reporter'
  | 'official_media'
  | 'center_admin'
  | 'coordinator'
  | 'super_admin';

export const CURATOR_ROLES: ReadonlySet<ActorRole> = new Set([
  'super_admin',
  'coordinator',
  'official_media',
  'field_reporter',
]);

/** Roles that may hold a credential. center_admin has one but cannot curate reports. */
const CREDENTIAL_ROLES: ReadonlySet<ActorRole> = new Set([...CURATOR_ROLES, 'center_admin']);

export const ONTOLOGY_ADMIN_ROLES: ReadonlySet<ActorRole> = new Set([
  'super_admin',
  'coordinator',
]);

const COOKIE_NAME = 'ayudaec_curator';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
/** Más corta: si en Authentik le quitan el rol a alguien, aquí se nota al volver a entrar. */
const SSO_TTL_MS = 4 * 60 * 60 * 1000;
const LOGIN_COOKIE = 'ayudaec_login';
const LOGIN_TTL_MS = 10 * 60 * 1000;

interface TokenBinding {
  role: ActorRole;
  hash: string;
}

interface SessionPayload {
  role: ActorRole;
  exp: number;
  /** Sesión abierta con una credencial compartida. */
  token_hash?: string;
  /** Sesión abierta con una cuenta de Authentik. */
  sub?: string;
  name?: string;
}

/** Lo que hay que recordar entre que la persona sale hacia Authentik y vuelve. */
export interface LoginAttempt {
  state: string;
  nonce: string;
  verifier: string;
  view: string;
}

export function ssoConfigured(): boolean {
  return ['AUTHENTIK_ISSUER_URL', 'AUTHENTIK_CLIENT_ID', 'AUTHENTIK_CLIENT_SECRET'].every((k) => process.env[k]?.trim())
    && Boolean(process.env.AUTHENTIK_REDIRECT_URI?.trim() || process.env.APP_URL?.trim());
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, 'hex');
    const right = Buffer.from(b, 'hex');
    if (left.length === 0 || left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

function parseRole(raw: string): ActorRole | null {
  const role = raw.trim() as ActorRole;
  if (CREDENTIAL_ROLES.has(role)) return role;
  return null;
}

/**
 * CURATOR_TOKENS format (hashes only, never raw tokens in the repo):
 *   coordinator:<sha256hex>,super_admin:<sha256hex>
 * Respaldo y uso desde programas: las personas entran con su cuenta (sso.ts).
 */
export function parseCuratorTokenBindings(raw = process.env.CURATOR_TOKENS || ''): TokenBinding[] {
  const out: TokenBinding[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const sep = trimmed.indexOf(':');
    if (sep <= 0) continue;
    const role = parseRole(trimmed.slice(0, sep));
    const hash = trimmed.slice(sep + 1).trim().toLowerCase();
    if (!role || !/^[a-f0-9]{64}$/.test(hash)) continue;
    out.push({ role, hash });
  }
  return out;
}

/** Sin SESSION_SECRET las sesiones funcionan igual, pero se cierran al reiniciar el servidor. */
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function sessionSecret(): string {
  return (process.env.SESSION_SECRET || '').trim() || EPHEMERAL_SECRET;
}

/** Clave aparte: la cookie del intento de entrada nunca puede pasar por una sesión. */
const loginSecret = () => crypto.createHmac('sha256', sessionSecret()).update('ayudaec:login:v1').digest('hex');

function signSession(payload: object, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function readSigned(token: string, secret: string): unknown {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { exp?: number } | null;
    return parsed && Number.isFinite(parsed.exp) && parsed.exp! >= Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function readSession(token: string, secret: string): SessionPayload | null {
  const parsed = readSigned(token, secret) as SessionPayload | null;
  if (!parsed?.role || !CREDENTIAL_ROLES.has(parsed.role)) return null;
  if (typeof parsed.sub === 'string' && parsed.sub) return parsed;
  return parsed.token_hash && /^[a-f0-9]{64}$/.test(parsed.token_hash) ? parsed : null;
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Both headers count: internal messaging uses Authorization for the sender's identity session. */
function presentedTokens(req: Request): string[] {
  const header = req.headers.authorization;
  const bearer = typeof header === 'string' && header.toLowerCase().startsWith('bearer ') ? header.slice(7) : '';
  const alt = req.headers['x-curator-token'];
  return [bearer, typeof alt === 'string' ? alt : ''].map((token) => token.trim()).filter(Boolean);
}

export function resolveRoleFromToken(rawToken: string): ActorRole | null {
  const token = rawToken.trim();
  if (!token) return null;
  const hash = sha256Hex(token);
  for (const binding of parseCuratorTokenBindings()) {
    if (timingSafeEqualHex(hash, binding.hash)) return binding.role;
  }
  return null;
}

export interface ResolvedActor {
  role: ActorRole;
  authenticated: boolean;
  source: 'bearer' | 'cookie' | 'sso' | 'public';
  /** Solo con cuenta propia: la credencial compartida no dice quién es. */
  name?: string;
  /** Identifica la cuenta o la credencial, para saber qué centros tiene asignados. */
  account?: string;
}

export const ssoAccount = (sub: string) => `sso:${sub}`;
/** Una credencial compartida se identifica por el inicio de su huella: no permite reconstruirla. */
export const sharedAccount = (hash: string) => `credencial:${hash.slice(0, 16)}`;

/** Cómo aparece en la auditoría quien hizo el cambio. */
export const actorLabel = (actor: ResolvedActor) => actor.name ?? `Rol ${actor.role}`;

/**
 * Resolves the actor exclusively on the server.
 * Client-supplied actor_role in body or query is ignored.
 */
export function resolveActor(req: Request): ResolvedActor {
  for (const token of presentedTokens(req)) {
    const role = resolveRoleFromToken(token);
    if (role) return { role, authenticated: true, source: 'bearer', account: sharedAccount(sha256Hex(token)) };
  }

  const secret = sessionSecret();
  const cookie = readCookie(req, COOKIE_NAME);
  if (secret && cookie) {
    const session = readSession(cookie, secret);
    if (session && sessionStillBound(session)) {
      return session.sub
        ? { role: session.role, authenticated: true, source: 'sso', name: session.name, account: ssoAccount(session.sub) }
        : { role: session.role, authenticated: true, source: 'cookie', account: sharedAccount(session.token_hash!) };
    }
  }

  return { role: 'public', authenticated: false, source: 'public' };
}

export function isCuratorRole(role: string): boolean {
  return CURATOR_ROLES.has(role as ActorRole);
}

export function isOntologyAdminRole(role: string): boolean {
  return ONTOLOGY_ADMIN_ROLES.has(role as ActorRole);
}

/** Answers 401 without a credential, 403 when its role is not allowed. */
export function requireRole(
  req: Request,
  res: Response,
  allowed: ReadonlySet<string>,
  forbiddenMessage: string
): ResolvedActor | null {
  const actor = resolveActor(req);
  if (actor.authenticated && allowed.has(actor.role)) return actor;
  res.status(actor.authenticated ? 403 : 401).json({
    error: actor.authenticated
      ? forbiddenMessage
      : 'Se requiere una credencial válida. Elegir un rol en pantalla no autoriza esta acción.',
  });
  return null;
}

export function requireCurator(req: Request, res: Response): ResolvedActor | null {
  const actor = resolveActor(req);
  if (!actor.authenticated || !isCuratorRole(actor.role)) {
    res.status(actor.authenticated ? 403 : 401).json({
      error: 'Se requiere credencial de curación válida. El rol declarado por el cliente no autoriza esta acción.',
    });
    return null;
  }
  return actor;
}

export function requireOntologyAdmin(req: Request, res: Response): ResolvedActor | null {
  const actor = resolveActor(req);
  if (!actor.authenticated || !isOntologyAdminRole(actor.role)) {
    res.status(actor.authenticated ? 403 : 401).json({
      error: 'Se requiere credencial de Coordinador o Super Admin. El rol declarado por el cliente no autoriza esta acción.',
    });
    return null;
  }
  return actor;
}

function sessionStillBound(session: SessionPayload): boolean {
  if (session.sub) return ssoConfigured();
  const { token_hash: hash } = session;
  if (!hash) return false;
  return parseCuratorTokenBindings().some(
    (binding) => binding.role === session.role && timingSafeEqualHex(binding.hash, hash)
  );
}

export function issueCuratorSessionCookie(res: Response, role: ActorRole, rawToken: string): boolean {
  const secret = sessionSecret();
  if (!secret) return false;
  const tokenHash = sha256Hex(rawToken.trim());
  if (!sessionStillBound({ role, exp: Date.now() + SESSION_TTL_MS, token_hash: tokenHash })) return false;
  const token = signSession({ role, exp: Date.now() + SESSION_TTL_MS, token_hash: tokenHash }, secret);
  setCookie(res, COOKIE_NAME, token, '/', SESSION_TTL_MS);
  return true;
}

/** Lax, no Strict: la vuelta desde Authentik es una navegación que viene de otro sitio. */
function setCookie(res: Response, name: string, value: string, path: string, ttlMs: number): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; HttpOnly; Path=${path}; SameSite=Lax; Max-Age=${Math.floor(ttlMs / 1000)}${secure}`);
}

export function issueSsoSessionCookie(res: Response, person: { role: ActorRole; sub: string; name: string }): void {
  const payload: SessionPayload = { ...person, exp: Date.now() + SSO_TTL_MS };
  setCookie(res, COOKIE_NAME, signSession(payload, sessionSecret()), '/', SSO_TTL_MS);
}

export function issueLoginCookie(res: Response, attempt: LoginAttempt): void {
  setCookie(res, LOGIN_COOKIE, signSession({ ...attempt, exp: Date.now() + LOGIN_TTL_MS }, loginSecret()), '/api/auth', LOGIN_TTL_MS);
}

export function readLoginCookie(req: Request): LoginAttempt | null {
  const cookie = readCookie(req, LOGIN_COOKIE);
  return cookie ? readSigned(cookie, loginSecret()) as LoginAttempt | null : null;
}

export function clearLoginCookie(res: Response): void {
  setCookie(res, LOGIN_COOKIE, '', '/api/auth', 0);
}

export function clearCuratorSessionCookie(res: Response): void {
  setCookie(res, COOKIE_NAME, '', '/', 0);
}

export function hashCuratorToken(rawToken: string): string {
  return sha256Hex(rawToken);
}
