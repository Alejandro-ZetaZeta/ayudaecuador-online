import crypto from 'node:crypto';
import type { ConsentRecord } from './consent.ts';
import { loadPersisted, savePersisted } from './persistence.ts';

export interface VerifiedSenderSession {
  token_hash: string;
  sender_id: string;
  display_name: string;
  organization: string;
  role_declared: 'ciudadano' | 'empresa' | 'ong' | 'entidad_publica' | 'voluntario';
  id_doc_hash: string;
  id_doc_masked: string;
  verified_at: string;
  consent?: ConsentRecord;
}

export interface InternalThreadMessage {
  id: string;
  sender_id: string;
  sender_display: string;
  sender_org: string;
  body: string;
  sent_at: string;
}

export type ThreadStatus = 'activo' | 'denunciado' | 'bloqueado';

export interface InternalMessageThread {
  id: string;
  folio: string;
  target_slug: string;
  target_name: string;
  subject: string;
  creator_sender_id: string;
  creator_display: string;
  creator_org: string;
  creator_id_masked: string;
  status: ThreadStatus;
  flag_reason: string | null;
  created_at: string;
  updated_at: string;
  messages: InternalThreadMessage[];
}

const MESSAGING_SNAPSHOT = 'messaging';
const VALID_SESSION_ROLES = new Set<VerifiedSenderSession['role_declared']>([
  'ciudadano',
  'empresa',
  'ong',
  'entidad_publica',
  'voluntario',
]);

interface MessagingPersistedState {
  threads: InternalMessageThread[];
  sessions: VerifiedSenderSession[];
}

const sessionsByTokenHash = new Map<string, VerifiedSenderSession>();
const threadsStore: InternalMessageThread[] = [];

function isValidThreadStatus(value: unknown): value is ThreadStatus {
  return value === 'activo' || value === 'denunciado' || value === 'bloqueado';
}

function isValidSessionRole(value: unknown): value is VerifiedSenderSession['role_declared'] {
  return VALID_SESSION_ROLES.has(value as VerifiedSenderSession['role_declared']);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function parsePersistedMessage(raw: unknown): InternalThreadMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (
    !isNonEmptyString(m.id) ||
    !isNonEmptyString(m.sender_id) ||
    typeof m.sender_display !== 'string' ||
    typeof m.sender_org !== 'string' ||
    typeof m.body !== 'string' ||
    !isNonEmptyString(m.sent_at)
  ) {
    return null;
  }
  return {
    id: m.id,
    sender_id: m.sender_id,
    sender_display: m.sender_display,
    sender_org: m.sender_org,
    body: m.body,
    sent_at: m.sent_at,
  };
}

function parsePersistedThread(raw: unknown): InternalMessageThread | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (
    !isNonEmptyString(t.id) ||
    !isNonEmptyString(t.folio) ||
    typeof t.target_slug !== 'string' ||
    typeof t.target_name !== 'string' ||
    typeof t.subject !== 'string' ||
    !isNonEmptyString(t.creator_sender_id) ||
    typeof t.creator_display !== 'string' ||
    typeof t.creator_org !== 'string' ||
    typeof t.creator_id_masked !== 'string' ||
    !isValidThreadStatus(t.status) ||
    (t.flag_reason !== null && typeof t.flag_reason !== 'string') ||
    !isNonEmptyString(t.created_at) ||
    !isNonEmptyString(t.updated_at) ||
    !Array.isArray(t.messages)
  ) {
    return null;
  }

  const messages: InternalThreadMessage[] = [];
  const seenMessageIds = new Set<string>();
  for (const rawMessage of t.messages) {
    const message = parsePersistedMessage(rawMessage);
    if (!message || seenMessageIds.has(message.id)) continue;
    seenMessageIds.add(message.id);
    messages.push(message);
  }

  return {
    id: t.id,
    folio: t.folio,
    target_slug: t.target_slug,
    target_name: t.target_name,
    subject: t.subject,
    creator_sender_id: t.creator_sender_id,
    creator_display: t.creator_display,
    creator_org: t.creator_org,
    creator_id_masked: t.creator_id_masked,
    status: t.status,
    flag_reason: t.flag_reason,
    created_at: t.created_at,
    updated_at: t.updated_at,
    messages,
  };
}

function parsePersistedSession(raw: unknown): VerifiedSenderSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (
    !isNonEmptyString(s.token_hash) ||
    !isNonEmptyString(s.sender_id) ||
    typeof s.display_name !== 'string' ||
    typeof s.organization !== 'string' ||
    !isValidSessionRole(s.role_declared) ||
    !isNonEmptyString(s.id_doc_hash) ||
    typeof s.id_doc_masked !== 'string' ||
    !isNonEmptyString(s.verified_at)
  ) {
    return null;
  }
  return {
    token_hash: s.token_hash,
    sender_id: s.sender_id,
    display_name: s.display_name,
    organization: s.organization,
    role_declared: s.role_declared,
    id_doc_hash: s.id_doc_hash,
    id_doc_masked: s.id_doc_masked,
    verified_at: s.verified_at,
    consent: s.consent as ConsentRecord | undefined,
  };
}

function persistMessagingState(): void {
  savePersisted<MessagingPersistedState>(MESSAGING_SNAPSHOT, {
    threads: threadsStore,
    sessions: Array.from(sessionsByTokenHash.values()),
  });
}

function hydrateMessagingState(): void {
  const saved = loadPersisted<MessagingPersistedState>(MESSAGING_SNAPSHOT);
  if (!saved || typeof saved !== 'object') return;

  if (Array.isArray(saved.threads)) {
    for (const rawThread of saved.threads) {
      const thread = parsePersistedThread(rawThread);
      if (!thread) continue;
      if (threadsStore.some((existing) => existing.id === thread.id)) continue;
      threadsStore.push(thread);
    }
  }

  if (Array.isArray(saved.sessions)) {
    for (const rawSession of saved.sessions) {
      const session = parsePersistedSession(rawSession);
      if (!session) continue;
      if (sessionsByTokenHash.has(session.token_hash)) continue;
      sessionsByTokenHash.set(session.token_hash, session);
    }
  }
}

hydrateMessagingState();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function maskId(raw: string): string {
  const clean = raw.replace(/[^0-9A-Za-z]/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

export function createVerifiedIdentitySession(input: {
  full_name: string;
  id_document: string;
  organization?: string;
  role_declared: VerifiedSenderSession['role_declared'];
  consent?: ConsentRecord;
}): { token: string; session: Omit<VerifiedSenderSession, 'token_hash' | 'id_doc_hash' | 'consent'> } {
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const parts = input.full_name.trim().split(/\s+/).filter(Boolean);
  const displayName =
    parts.length > 1
      ? `${parts[0].slice(0, 20)} ${parts[1][0].toUpperCase()}.`
      : (parts[0] || 'Usuario').slice(0, 24);

  const session: VerifiedSenderSession = {
    token_hash: tokenHash,
    sender_id: `usr_${crypto.randomBytes(5).toString('hex')}`,
    display_name: displayName,
    organization: input.organization?.trim().slice(0, 90) || 'Ciudadano verificado',
    role_declared: input.role_declared,
    id_doc_hash: crypto.createHash('sha256').update(input.id_document.trim()).digest('hex'),
    id_doc_masked: maskId(input.id_document),
    verified_at: new Date().toISOString(),
    consent: input.consent,
  };

  sessionsByTokenHash.set(tokenHash, session);
  persistMessagingState();
  return {
    token: rawToken,
    session: {
      sender_id: session.sender_id,
      display_name: session.display_name,
      organization: session.organization,
      role_declared: session.role_declared,
      id_doc_masked: session.id_doc_masked,
      verified_at: session.verified_at,
    },
  };
}

export function resolveSessionFromAuthHeader(authHeader: string | undefined): VerifiedSenderSession | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length < 24) return null;
  return sessionsByTokenHash.get(hashToken(token)) || null;
}

/** Dos conversaciones con el mismo folio dejarían responder en la ajena. */
function newFolio(): string {
  for (let bytes = 2; ; bytes = Math.min(bytes + 1, 8)) {
    const folio = `MSG-EC-${crypto.randomBytes(bytes).toString('hex').toUpperCase()}`;
    if (!threadsStore.some((t) => t.folio === folio)) return folio;
  }
}

/** ¿El nombre o la organización harían pasar a esa persona por alguien del equipo? */
export function looksLikeStaff(name: string, organization: string): boolean {
  const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  // Letras de otros alfabetos que se ven iguales a las nuestras, o caracteres que no se ven
  const disguised = /[^\p{Script=Latin}\p{Script=Common}]|\p{Cf}/u;
  return [plain(name), plain(organization)].some((text) => disguised.test(text) || /verificad|ayuda\s*ecuador/.test(text))
    || /gestor|coordinador|moderador|administrador|equipo|super.?admin/.test(plain(name))
    || /^\s*(?:gestor|moderador|administrador|super.?admin)/.test(plain(organization));
}

export function createMessageThread(input: {
  session: VerifiedSenderSession;
  target_slug: string;
  target_name: string;
  subject: string;
  initial_message: string;
}): InternalMessageThread {
  const now = new Date().toISOString();
  const thread: InternalMessageThread = {
    id: `thr_${crypto.randomBytes(6).toString('hex')}`,
    folio: newFolio(),
    target_slug: input.target_slug.trim().slice(0, 90),
    target_name: input.target_name.trim().slice(0, 140),
    subject: input.subject.trim().slice(0, 120),
    creator_sender_id: input.session.sender_id,
    creator_display: input.session.display_name,
    creator_org: input.session.organization,
    creator_id_masked: input.session.id_doc_masked,
    status: 'activo',
    flag_reason: null,
    created_at: now,
    updated_at: now,
    messages: [
      {
        id: `msg_${crypto.randomBytes(5).toString('hex')}`,
        sender_id: input.session.sender_id,
        sender_display: input.session.display_name,
        sender_org: input.session.organization,
        body: input.initial_message.trim().slice(0, 1200),
        sent_at: now,
      },
    ],
  };
  threadsStore.unshift(thread);
  persistMessagingState();
  return thread;
}

export function listThreadsForActor(input: {
  session: VerifiedSenderSession | null;
  isModerator: boolean;
  target_slug?: string;
}): InternalMessageThread[] {
  const slug = (input.target_slug || '').trim();
  return threadsStore.filter((t) => {
    if (slug && t.target_slug !== slug) return false;
    if (input.isModerator) return true;
    return Boolean(input.session && t.creator_sender_id === input.session.sender_id);
  });
}

export function appendMessageToThread(input: {
  thread_id: string;
  session: VerifiedSenderSession | null;
  moderator_role?: string | null;
  body: string;
}): { thread?: InternalMessageThread; error?: string; statusCode?: number } {
  const thread = threadsStore.find((t) => t.id === input.thread_id || t.folio === input.thread_id);
  if (!thread) return { error: 'Conversación no encontrada.', statusCode: 404 };
  if (thread.status === 'bloqueado') {
    return { error: 'Esta conversación está bloqueada por seguridad.', statusCode: 403 };
  }

  const isOwner = Boolean(input.session && thread.creator_sender_id === input.session.sender_id);
  const isMod = Boolean(input.moderator_role);
  if (!isOwner && !isMod) {
    return { error: 'Identifícate para responder en esta conversación.', statusCode: 403 };
  }

  const now = new Date().toISOString();
  thread.messages.push({
    id: `msg_${crypto.randomBytes(5).toString('hex')}`,
    sender_id: input.session ? input.session.sender_id : `mod_${input.moderator_role}`,
    sender_display: input.session ? input.session.display_name : `Gestor (${input.moderator_role})`,
    sender_org: input.session ? input.session.organization : 'Equipo verificado',
    body: input.body.trim().slice(0, 1200),
    sent_at: now,
  });
  thread.updated_at = now;
  persistMessagingState();
  return { thread };
}

export function flagOrBlockThread(input: {
  thread_id: string;
  status: 'denunciado' | 'bloqueado';
  reason: string;
}): InternalMessageThread | null {
  const thread = threadsStore.find((t) => t.id === input.thread_id || t.folio === input.thread_id);
  if (!thread) return null;
  thread.status = input.status;
  thread.flag_reason = input.reason.trim().slice(0, 240);
  thread.updated_at = new Date().toISOString();
  persistMessagingState();
  return thread;
}
