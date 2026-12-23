import crypto from 'node:crypto';
import { Router } from 'express';
import {
  RIGHTS, RIGHTS_SCOPES, RIGHTS_STATUS, type RightsRequest, type RightsStatus,
} from '../src/types/rightsRequests.ts';
import { UnreadableFileError } from './atRest.ts';
import { requireRole } from './auth/actor.ts';
import { privateFiles as storage, readRecord } from './privateFiles.ts';

/** Plazo de la LOPDP para atender una solicitud, contado en días corridos para no pasarse. */
export const RIGHTS_DAYS = 15;
const ADMIN: ReadonlySet<string> = new Set(['super_admin']);
const fileOf = (folio: string) => `derechos/${folio}.json`;

const text = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

function parse(raw: unknown): { error: string } | Pick<RightsRequest,
  'right_type' | 'subject_scope' | 'requester_name' | 'requester_email' | 'reference' | 'details'> {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const right_type = text(body.right_type, 40).toLowerCase();
  const subject_scope = text(body.subject_scope, 40).toLowerCase() || 'general';
  const requester_name = text(body.requester_name, 151);
  const requester_email = text(body.requester_email, 191).toLowerCase();
  const details = text(body.details, 2001);
  if (body.lopdp_consent_accepted !== true) return { error: 'Confirma que los datos son tuyos o que representas a su titular.' };
  if (!RIGHTS.some((r) => r.id === right_type)) return { error: 'Elige qué quieres pedir.' };
  if (!RIGHTS_SCOPES.some((s) => s.id === subject_scope)) return { error: 'Elige sobre qué datos es tu solicitud.' };
  if (requester_name.length < 3 || requester_name.length > 150) return { error: 'Escribe tu nombre completo (entre 3 y 150 letras).' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requester_email) || requester_email.length > 190) return { error: 'Escribe un correo válido para responderte.' };
  if (details.length < 10 || details.length > 2000) return { error: 'Explica tu solicitud con entre 10 y 2000 letras.' };
  return { right_type, subject_scope, requester_name, requester_email, details, reference: text(body.reference_uuid, 40) || null };
}

async function read(folio: string): Promise<RightsRequest | null> {
  if (!/^ARCO-EC-\d{8}-[A-F0-9]{8}$/.test(folio)) return null;
  return readRecord<RightsRequest>(fileOf(folio));
}

const save = (r: RightsRequest) => storage.put(fileOf(r.folio), Buffer.from(JSON.stringify(r)));

/** Cualquiera envía. No se confirma nada que no haya quedado guardado. */
export function publicRightsRouter(consentVersion: string): Router {
  const router = Router();
  router.post('/', async (req, res) => {
    const parsed = parse(req.body);
    if ('error' in parsed) {
      res.status(422).json(parsed);
      return;
    }
    const now = new Date();
    const folio = `ARCO-EC-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const request: RightsRequest = {
      ...parsed, folio, consent_version: consentVersion, status: 'nueva', resolution: '',
      created_at: now.toISOString(), updated_at: now.toISOString(),
      due_at: new Date(now.getTime() + RIGHTS_DAYS * 86_400_000).toISOString(),
    };
    try {
      if (!(await storage.hasRoom(8192))) throw new Error('No queda espacio (UPLOADS_MAX_MB).');
      await save(request);
    } catch (err) {
      console.error('[derechos]', (err as Error).message);
      res.status(503).json({ error: 'No pudimos guardar tu solicitud. Intenta otra vez en un momento.' });
      return;
    }
    res.status(201).json({
      folio,
      status: 'received',
      right_type: request.right_type,
      subject_scope: request.subject_scope,
      reference_uuid: request.reference,
      consent_version: consentVersion,
      sla_days: RIGHTS_DAYS,
      due_at: request.due_at,
      message: `Guardamos tu solicitud. Te responderemos al correo que escribiste en un máximo de ${RIGHTS_DAYS} días.`,
    });
  });
  return router;
}

/** Bandeja de solicitudes: solo administración, porque trae nombres y correos. */
export function adminRightsRouter(): Router {
  const router = Router();
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    if (requireRole(req, res, ADMIN, 'Solo administración puede ver las solicitudes de derechos.')) next();
  });

  router.get('/', async (_req, res) => {
    try {
      const requests: RightsRequest[] = [];
      let unreadable = 0;
      for (const key of (await storage.list('derechos')).filter((k) => k.endsWith('.json'))) {
        try {
          const request = await readRecord<RightsRequest>(key);
          if (request) requests.push(request);
        } catch (err) {
          if (!(err instanceof UnreadableFileError)) throw err;
          console.error('[derechos]', err.message);
          unreadable += 1;
        }
      }
      requests.sort((a, b) => a.due_at.localeCompare(b.due_at));
      res.json({ count: requests.length, unreadable, requests });
    } catch (err) {
      console.error('[derechos]', (err as Error).message);
      res.status(503).json({ error: 'No pudimos leer las solicitudes. Intenta otra vez.' });
    }
  });

  router.patch('/:folio', async (req, res) => {
    const status = req.body?.status as RightsStatus;
    if (typeof status !== 'string' || !Object.hasOwn(RIGHTS_STATUS, status)) {
      res.status(422).json({ error: 'Estado inválido.' });
      return;
    }
    try {
      const current = await read(req.params.folio);
      if (!current) {
        res.status(404).json({ error: 'Solicitud no encontrada.' });
        return;
      }
      const resolution = req.body?.resolution === undefined ? current.resolution : text(req.body.resolution, 2000);
      if (status === 'respondida' && resolution.length < 5) {
        res.status(422).json({ error: 'Anota qué se respondió o qué se hizo.' });
        return;
      }
      const request = { ...current, status, resolution, updated_at: new Date().toISOString() };
      await save(request);
      res.json({ request });
    } catch (err) {
      console.error('[derechos]', (err as Error).message);
      res.status(503).json({ error: 'No pudimos guardar el cambio. Intenta otra vez.' });
    }
  });
  return router;
}
