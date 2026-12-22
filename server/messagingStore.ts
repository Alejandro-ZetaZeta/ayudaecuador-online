import crypto from 'node:crypto';

export interface VerifiedSenderSession {
  token_hash: string;
  sender_id: string;
  display_name: string;
  organization: string;
  role_declared: 'ciudadano' | 'empresa' | 'ong' | 'entidad_publica' | 'voluntario';
  id_doc_hash: string;
  id_doc_masked: string;
  verified_at: string;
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

const sessionsByTokenHash = new Map<string, VerifiedSenderSession>();
const threadsStore: InternalMessageThread[] = [];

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
}): { token: string; session: Omit<VerifiedSenderSession, 'token_hash' | 'id_doc_hash'> } {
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
  };

  sessionsByTokenHash.set(tokenHash, session);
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
    folio: `MSG-EC-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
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
  return thread;
}
