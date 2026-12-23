import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';
import {
  MAX_PHOTOS,
  QUICK_TOPICS,
  topicLabel,
  type QuickReport,
  type QuickReportKind,
  type QuickReportStatus,
} from '../src/types/quickReports.ts';
import { UnreadableFileError } from './atRest.ts';
import { readConsent } from './consent.ts';
import { requireOntologyAdmin } from './auth/actor.ts';
import { createIntakeReport } from './intakeStore.ts';
import { decodePhoto, EXTENSION, privateFiles as storage, readRecord } from './privateFiles.ts';

const STATUSES = new Set<QuickReportStatus>(['nuevo', 'en_atencion', 'resuelto']);

const reports = new Map<string, QuickReport>();
const inFlight = new Map<string, Promise<QuickReport>>();
let loading: Promise<void> | null = null;
/** Pedidos que no se pueden abrir. No deben impedir que entren otros, pero el equipo tiene que saberlo. */
let unreadable = 0;

const recordKey = (id: string) => `reports/${id}.json`;

/** Carga los reportes guardados una sola vez; si falla, el siguiente intento reintenta. */
function ensureLoaded(): Promise<void> {
  loading ??= (async () => {
    let lost = 0;
    const keys = (await storage.list('reports')).filter((k) => k.endsWith('.json'));
    for (let i = 0; i < keys.length; i += 20) {
      const records = await Promise.all(keys.slice(i, i + 20).map((k) => readRecord<QuickReport>(k).catch((err: Error) => {
        if (!(err instanceof UnreadableFileError)) throw err;
        console.error('[quick-reports]', err.message);
        lost += 1;
        return null;
      })));
      for (const report of records) if (report) reports.set(report.id, report);
    }
    unreadable = lost;
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

async function save(report: QuickReport): Promise<void> {
  await storage.put(recordKey(report.id), Buffer.from(JSON.stringify(report)));
  reports.set(report.id, report);
}

type Draft = Omit<QuickReport, 'id' | 'photos' | 'status' | 'published_code' | 'created_at' | 'updated_at'>;

function parseBody(raw: unknown): { error: string } | { draft: Draft; photos: { body: Buffer; type: string }[] } {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = (key: string, max: number) =>
    typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, max) : '';

  if (body.kind !== 'ayuda' && body.kind !== 'reporte') return { error: 'Tipo de reporte inválido.' };
  const kind: QuickReportKind = body.kind;
  const topic = text('topic', 40);
  if (!QUICK_TOPICS[kind].some((t) => t.id === topic)) return { error: 'Elige qué está pasando.' };

  const details = text('details', 1000);
  const phone = text('phone', 30);
  const digits = phone.replace(/\D/g, '').length;
  if (phone && (digits < 7 || digits > 13)) return { error: 'Revisa el teléfono: le faltan o le sobran números.' };
  if (kind === 'ayuda' && !phone) return { error: 'Escribe un teléfono para poder contactarte.' };

  const province = text('province', 60);
  if (province && !ECUADOR_PROVINCES.includes(province)) return { error: 'Provincia inválida.' };
  const place = text('place', 220);

  let latitude: number | null = null;
  let longitude: number | null = null;
  if (body.latitude != null || body.longitude != null) {
    if (typeof body.latitude !== 'number' || typeof body.longitude !== 'number') {
      return { error: 'Ubicación inválida.' };
    }
    latitude = body.latitude;
    longitude = body.longitude;
    if (!(latitude > -5.2 && latitude < 1.8 && longitude > -92.3 && longitude < -75)) {
      return { error: 'Tu ubicación aparece fuera de Ecuador. Escribe la provincia y el lugar.' };
    }
  }
  if (latitude === null && (!province || place.length < 3)) {
    return { error: 'Indica dónde es: usa tu ubicación, o elige provincia y escribe el lugar.' };
  }

  const rawPhotos = body.photos === undefined ? [] : body.photos;
  if (!Array.isArray(rawPhotos) || rawPhotos.length > MAX_PHOTOS) {
    return { error: `Puedes subir hasta ${MAX_PHOTOS} fotos.` };
  }
  const photos: { body: Buffer; type: string }[] = [];
  for (const item of rawPhotos) {
    const photo = decodePhoto(item);
    if ('error' in photo) return photo;
    photos.push(photo);
  }
  if (kind === 'reporte' && !details && photos.length === 0) {
    return { error: 'Agrega una foto o cuenta brevemente qué pasa.' };
  }

  return {
    draft: {
      idempotency_key: text('idempotency_key', 80) || null,
      kind, topic, details, phone, province, place, latitude, longitude,
      consent: readConsent(body),
    },
    photos,
  };
}

/** Fotos por conexión y hora. Un albergue puede compartir una sola: al pasarse, el pedido entra igual, sin fotos. */
const PHOTOS_PER_HOUR = 90;
const photoLog = new Map<string, number[]>();
function photosAllowed(ip: string, count: number): boolean {
  const since = Date.now() - 3_600_000;
  if (photoLog.size > 5000) for (const [k, v] of photoLog) if (!v.some((t) => t > since)) photoLog.delete(k);
  const recent = (photoLog.get(ip) ?? []).filter((t) => t > since);
  const ok = recent.length + count <= PHOTOS_PER_HOUR;
  if (ok) recent.push(...Array<number>(count).fill(Date.now()));
  photoLog.set(ip, recent);
  return ok;
}

async function createReport(draft: Draft, photos: { body: Buffer; type: string }[]): Promise<QuickReport> {
  const id = `AY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const stored = await Promise.all(
    photos.map(async (photo, i) => {
      const key = `photos/${id}-${i}.${EXTENSION[photo.type]}`;
      await storage.put(key, photo.body);
      return { key, type: photo.type };
    })
  );
  const now = new Date().toISOString();
  const report: QuickReport = {
    ...draft, id, photos: stored, status: 'nuevo', published_code: null, created_at: now, updated_at: now,
  };
  await save(report);
  return report;
}

function storageError(res: Response, err: unknown): void {
  console.error('[quick-reports]', (err as Error).message);
  res.status(503).json({ error: 'No pudimos guardar o leer los datos. Intenta otra vez en un momento.' });
}

const INTAKE_CATEGORY: Record<string, string> = { via_cerrada: 'via', puente: 'via', deslizamiento: 'via' };

/** Canal privado: cualquiera envía, solo coordinación y administración leen. */
export function createQuickReportsRouter(submitLimiter: RequestHandler): Router {
  const router = Router();

  router.post('/', submitLimiter, async (req, res) => {
    const parsed = parseBody(req.body);
    if ('error' in parsed) {
      res.status(422).json({ error: parsed.error });
      return;
    }
    const key = parsed.draft.idempotency_key;
    try {
      await ensureLoaded();
      const existing = key ? [...reports.values()].find((r) => r.idempotency_key === key) : undefined;
      if (existing) {
        res.json({ id: existing.id, photos_saved: existing.photos.length });
        return;
      }
      let pending = key ? inFlight.get(key) : undefined;
      if (!pending) {
        // El texto de un pedido nunca se rechaza por espacio: solo se dejan fuera las fotos.
        const bytes = parsed.photos.reduce((n, p) => n + p.body.length, 0);
        const ip = req.ip ?? '';
        pending = storage.hasRoom(bytes, 0.95).then((room) =>
          createReport(parsed.draft, !parsed.photos.length || (room && photosAllowed(ip, parsed.photos.length)) ? parsed.photos : []));
        if (key) {
          inFlight.set(key, pending);
          const clear = () => inFlight.delete(key);
          pending.then(clear, clear);
        }
      }
      const report = await pending;
      res.status(201).json({ id: report.id, photos_saved: report.photos.length });
    } catch (err) {
      storageError(res, err);
    }
  });

  // Todo lo que sigue exige credencial verificada en el servidor.
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    if (requireOntologyAdmin(req, res)) next();
  });

  router.get('/', async (_req, res) => {
    try {
      await ensureLoaded();
      const items = [...reports.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
      res.json({ count: items.length, unreadable, reports: items });
    } catch (err) {
      storageError(res, err);
    }
  });

  router.param('id', async (_req, res, next, id: string) => {
    try {
      await ensureLoaded();
      if (reports.has(id)) next();
      else res.status(404).json({ error: 'Reporte no encontrado.' });
    } catch (err) {
      storageError(res, err);
    }
  });

  router.get('/:id/photos/:index', async (req, res) => {
    try {
      const photo = reports.get(req.params.id)?.photos[Number(req.params.index)];
      const body = photo ? await storage.get(photo.key) : null;
      if (!photo || !body) {
        res.status(404).json({ error: 'Foto no encontrada.' });
        return;
      }
      res.type(photo.type).send(body);
    } catch (err) {
      storageError(res, err);
    }
  });

  router.patch('/:id', async (req, res) => {
    const status = req.body?.status as QuickReportStatus;
    if (!STATUSES.has(status)) {
      res.status(422).json({ error: 'Estado inválido.' });
      return;
    }
    try {
      const report = { ...reports.get(req.params.id)!, status, updated_at: new Date().toISOString() };
      await save(report);
      res.json({ report });
    } catch (err) {
      storageError(res, err);
    }
  });

  // Pasa un reporte a la cola editorial existente, sin teléfono, fotos ni coordenadas.
  router.post('/:id/publish', async (req, res) => {
    const current = reports.get(req.params.id)!;
    if (current.kind !== 'reporte') {
      res.status(422).json({ error: 'Los pedidos de ayuda son privados y no se publican.' });
      return;
    }
    if (current.published_code) {
      res.json({ report: current });
      return;
    }
    try {
      const { item } = createIntakeReport({
        raw_input: `${topicLabel(current.kind, current.topic)}: ${current.details || current.place || current.province}`,
        category: INTAKE_CATEGORY[current.topic] || 'alerta',
        province: current.province || null,
        address_or_ref: current.place || null,
        idempotency_key: `quick_${current.id}`,
      });
      const report = { ...current, published_code: item.code, updated_at: new Date().toISOString() };
      await save(report);
      res.json({ report });
    } catch (err) {
      storageError(res, err);
    }
  });

  router.delete('/:id', async (req, res) => {
    const report = reports.get(req.params.id)!;
    try {
      await Promise.all(report.photos.map((p) => storage.remove(p.key)));
      await storage.remove(recordKey(report.id));
      reports.delete(report.id);
      res.status(204).end();
    } catch (err) {
      storageError(res, err);
    }
  });

  return router;
}
