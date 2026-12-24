import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';
import { WALL_KINDS, WALL_MAX_PHOTOS, type TeamWallPost, type WallKind, type WallPost } from '../src/types/wall.ts';
import { UnreadableFileError } from './atRest.ts';
import { requireRole } from './auth/actor.ts';
import { hasRole, REVIEWERS } from './auth/routeGuards.ts';
import { readConsent, type ConsentRecord } from './consent.ts';
import { decodePhoto, EXTENSION, privateFiles as storage, readRecord } from './privateFiles.ts';

/** El muro nunca ocupa más de la mitad del espacio: el resto es para pedidos de ayuda. */
const DISK_SHARE = 0.5;
const MAX_PENDING = 500;
const REVIEWER_SET: ReadonlySet<string> = new Set(REVIEWERS);

interface StoredPost extends Omit<TeamWallPost, 'photos' | 'same_photo_as'> {
  idempotency_key: string | null;
  photos: { key: string; type: string; sha256: string }[];
  lopdp_consent?: ConsentRecord;
}

const posts = new Map<string, StoredPost>();
let loading: Promise<void> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function ensureLoaded(): Promise<void> {
  loading ??= (async () => {
    for (const key of (await storage.list('wall')).filter((k) => k.endsWith('.json'))) {
      const post = await readRecord<StoredPost>(key).catch((err: Error) => {
        if (!(err instanceof UnreadableFileError)) throw err;
        console.error('[muro]', err.message);
        return null;
      });
      if (post) posts.set(post.id, post);
    }
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

async function save(post: StoredPost): Promise<void> {
  await storage.put(`wall/${post.id}.json`, Buffer.from(JSON.stringify(post)));
  posts.set(post.id, post);
}

const isPublic = (p: StoredPost) => p.status === 'publicada' && p.may_publish;

function toPublic(p: StoredPost): WallPost {
  const { id, kind, text, province, place, name, created_at } = p;
  return { id, kind, text, province, place, name, created_at, photos: p.photos.length };
}

function toTeam(p: StoredPost): TeamWallPost {
  const mine = new Set(p.photos.map((x) => x.sha256));
  const twin = [...posts.values()].find((o) => o.id !== p.id && o.photos.some((x) => mine.has(x.sha256)));
  return { ...toPublic(p), status: p.status, may_publish: p.may_publish, same_photo_as: twin?.id ?? null };
}

type Parsed = Omit<StoredPost, 'id' | 'photos' | 'status' | 'created_at'> & { files: { body: Buffer; type: string }[] };

function parse(raw: unknown): { error: string } | Parsed {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (key: string, max: number) => (typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, max) : '');
  if (!WALL_KINDS.some((k) => k.id === body.kind)) return { error: 'Elige qué quieres compartir.' };
  const kind = body.kind as WallKind;
  const text = str('text', 400);
  const province = str('province', 60);
  if (province && !ECUADOR_PROVINCES.includes(province)) return { error: 'Provincia inválida.' };
  if (text.length < 3) return { error: kind === 'animo' ? 'Escribe tu mensaje.' : 'Cuenta qué entregaste.' };
  if (kind !== 'animo' && !province) return { error: 'Elige la provincia donde ayudaste.' };

  const rawPhotos = body.photos ?? [];
  if (!Array.isArray(rawPhotos) || rawPhotos.length > WALL_MAX_PHOTOS) return { error: `Puedes subir hasta ${WALL_MAX_PHOTOS} fotos.` };
  if (kind !== 'animo' && !rawPhotos.length) return { error: 'Sube al menos una foto de la entrega.' };
  if (rawPhotos.length && body.consent !== true) return { error: 'Confirma que las personas de la foto están de acuerdo.' };
  const files: Parsed['files'] = [];
  for (const item of rawPhotos) {
    const photo = decodePhoto(item);
    if ('error' in photo) return photo;
    files.push(photo);
  }
  return {
    idempotency_key: str('idempotency_key', 80) || null,
    kind, text, province, place: str('place', 120), name: str('name', 60), may_publish: body.may_publish === true, files,
    lopdp_consent: readConsent(body),
  };
}

async function create({ files, ...draft }: Parsed): Promise<StoredPost | null> {
  const again = draft.idempotency_key && [...posts.values()].find((p) => p.idempotency_key === draft.idempotency_key);
  if (again) return again;
  const pending = [...posts.values()].filter((p) => p.status === 'pendiente').length;
  const bytes = files.reduce((n, f) => n + f.body.length, 0);
  if (pending >= MAX_PENDING || !(await storage.hasRoom(bytes, DISK_SHARE))) return null;

  const id = `MU-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const photos: StoredPost['photos'] = [];
  for (const [i, f] of files.entries()) {
    const key = `wall-photos/${id}-${i}.${EXTENSION[f.type]}`;
    await storage.put(key, f.body);
    photos.push({ key, type: f.type, sha256: crypto.createHash('sha256').update(f.body).digest('hex') });
  }
  const post: StoredPost = { ...draft, id, photos, status: 'pendiente', created_at: new Date().toISOString() };
  await save(post);
  return post;
}

/** Muro de ayuda: cualquiera envía, el equipo revisa y solo entonces sale al público. */
export function createWallRouter(submitLimiter: RequestHandler): Router {
  const router = Router();

  router.use((_req, res, next) => {
    ensureLoaded().then(() => next(), (err: Error) => {
      console.error('[muro]', err.message);
      res.status(503).json({ error: 'No pudimos leer el muro. Intenta otra vez en un momento.' });
    });
  });

  router.post('/', submitLimiter, async (req, res) => {
    const parsed = parse(req.body);
    if ('error' in parsed) {
      res.status(422).json(parsed);
      return;
    }
    try {
      // De uno en uno: así un reintento no se duplica y el tope se respeta.
      const task = queue.then(() => create(parsed));
      queue = task.catch(() => undefined);
      const post = await task;
      if (post) res.status(201).json({ id: post.id });
      else res.status(503).json({ error: 'Recibimos muchas fotos y el equipo las está revisando. Intenta más tarde.' });
    } catch (err) {
      console.error('[muro]', (err as Error).message);
      res.status(503).json({ error: 'No pudimos guardarlo. Intenta otra vez en un momento.' });
    }
  });

  const newest = (a: StoredPost, b: StoredPost) => b.created_at.localeCompare(a.created_at);

  router.get('/', (_req, res) => {
    const items = [...posts.values()].filter(isPublic).sort(newest).slice(0, 200).map(toPublic);
    res.json({ count: items.length, posts: items });
  });

  router.get('/equipo', (req, res) => {
    if (!requireRole(req, res, REVIEWER_SET, 'Tu credencial no permite revisar el muro.')) return;
    res.setHeader('Cache-Control', 'no-store, private');
    const items = [...posts.values()].sort(newest).map(toTeam);
    res.json({ count: items.length, posts: items });
  });

  router.get('/:id/fotos/:index', async (req, res) => {
    const post = posts.get(req.params.id);
    const photo = post?.photos[Number(req.params.index)];
    // Sin aprobar responde igual que si no existiera.
    if (!post || !photo || !(isPublic(post) || hasRole(req, REVIEWERS))) {
      res.status(404).json({ error: 'Foto no encontrada.' });
      return;
    }
    const body = await storage.get(photo.key).catch(() => null);
    if (!body) {
      res.status(404).json({ error: 'Foto no encontrada.' });
      return;
    }
    // Sin caché: si el equipo la retira, deja de verse enseguida.
    res.setHeader('Cache-Control', 'no-store');
    res.type(photo.type).send(body);
  });

  router.patch('/:id', async (req, res) => {
    if (!requireRole(req, res, REVIEWER_SET, 'Tu credencial no permite revisar el muro.')) return;
    const post = posts.get(req.params.id);
    const status = req.body?.status;
    if (!post) {
      res.status(404).json({ error: 'No encontramos ese envío.' });
    } else if (status !== 'publicada' && status !== 'pendiente') {
      res.status(422).json({ error: 'Estado inválido.' });
    } else if (status === 'publicada' && !post.may_publish) {
      res.status(422).json({ error: 'La persona pidió que solo lo vea el equipo.' });
    } else {
      try {
        const next: StoredPost = { ...post, status };
        await save(next);
        res.json({ post: toTeam(next) });
      } catch {
        res.status(503).json({ error: 'No pudimos guardar el cambio.' });
      }
    }
  });

  // Rechazar es borrar: no guardamos fotos que no deberían existir.
  router.delete('/:id', async (req, res) => {
    if (!requireRole(req, res, REVIEWER_SET, 'Tu credencial no permite revisar el muro.')) return;
    const post = posts.get(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'No encontramos ese envío.' });
      return;
    }
    try {
      for (const p of post.photos) await storage.remove(p.key);
      await storage.remove(`wall/${post.id}.json`);
      posts.delete(post.id);
      res.status(204).end();
    } catch {
      res.status(503).json({ error: 'No pudimos borrarlo. Intenta otra vez.' });
    }
  });

  return router;
}
