import { Router, type Request, type Response, type NextFunction } from 'express';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';
import { TIP_COLORS, TIP_GARMENTS, TIP_TIMES, type SightingTip } from '../src/types/reunificationTip.ts';
import { configuredInbox } from './reunificationTipStore.ts';

const allowedKeys = new Set(['receipt', 'receiver', 'consent', 'province', 'canton', 'sector', 'when', 'garment', 'color']);
const isPlace = (value: unknown): value is string => typeof value === 'string'
  && /^[\p{L}][\p{L} '\-]{1,59}$/u.test(value.trim());
const isReceipt = (value: unknown): value is string => typeof value === 'string'
  && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);

function parseTip(body: Record<string, unknown>): SightingTip | null {
  if (Object.keys(body).some(k => !allowedKeys.has(k)) || body.consent !== true) return null;
  const { province, canton, sector, when, garment, color } = body;
  if (typeof province !== 'string' || !ECUADOR_PROVINCES.includes(province)
    || !isPlace(canton) || !isPlace(sector)
    || typeof when !== 'string' || !TIP_TIMES.includes(when)
    || typeof garment !== 'string' || !TIP_GARMENTS.includes(garment)
    || typeof color !== 'string' || !TIP_COLORS.includes(color)) return null;
  return { province, canton: canton.trim(), sector: sector.trim(), when, garment, color };
}

export function tipRoutes() {
  const router = Router();
  let inbox: ReturnType<typeof configuredInbox> = null;
  let storageUnavailable = false;
  try {
    inbox = configuredInbox();
  } catch {
    storageUnavailable = true;
  }
  const unavailable = (res: Response) => res.status(503).json({
    error: 'La bandeja privada no está disponible. Si hay una emergencia, llama al 911.',
  });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  router.get('/channel', (_req, res) => {
    if (storageUnavailable) {
      unavailable(res);
      return;
    }
    if (!inbox) {
      res.json({ enabled: false });
      return;
    }
    if (!inbox.storageAvailable()) {
      unavailable(res);
      return;
    }
    try {
      inbox.current();
    } catch {
      unavailable(res);
      return;
    }
    res.json({ enabled: true, receiver: inbox.receiver });
  });
  if (!inbox) {
    router.use((_req, res) => { unavailable(res); });
    return router;
  }

  const clean = () => {
    try {
      inbox.current();
    } catch {
      console.error('[reunificación] No se pudo verificar la bandeja privada.');
    }
  };
  clean();
  setInterval(clean, 60_000).unref();

  router.post('/', (req, res) => {
    if (!inbox.storageAvailable()) {
      unavailable(res);
      return;
    }
    const tip = parseTip(req.body ?? {});
    if (!tip || !isReceipt(req.body.receipt)) {
      res.status(422).json({ error: 'Indica solo la zona general y las opciones del formulario, sin nombres, números ni fotos.' });
      return;
    }
    if (req.body.receiver !== inbox.receiver) {
      res.status(409).json({ error: 'El receptor ha cambiado. Revisa el destino antes de volver a enviar.' });
      return;
    }
    const result = inbox.submit(req.body.receipt, tip);
    if (!result) {
      res.status(409).json({ error: 'Ya se guardó un aviso diferente con este comprobante.' });
      return;
    }
    res.status(result.created ? 201 : 200).json(result.receipt);
  });

  const missing = (res: Response) => res.status(404).json({ error: 'Aviso no disponible o vencido.' });
  for (const action of ['status', 'withdraw']) {
    router.post('/' + action, (req, res) => {
      const secret = req.body?.receipt;
      const receipt = isReceipt(secret) && inbox.status(secret, action === 'withdraw');
      if (!receipt) missing(res);
      else res.json(receipt);
    });
  }

  // El permiso de esta bandeja es independiente del selector y de la sesión de curación.
  router.use((req, res, next) => {
    const bearer = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!bearer || !inbox.authorized(bearer)) {
      res.status(bearer ? 403 : 401).json({ error: 'Se requiere la credencial del equipo receptor.' });
      return;
    }
    next();
  });
  router.get('/inbox', (_req, res) => { res.json({ items: inbox.pending() }); });
  router.post('/read', (req, res) => {
    const purpose = req.body?.purpose;
    if (purpose !== 'triage' && purpose !== 'followup') {
      res.status(422).json({ error: 'Indica el motivo de la consulta.' });
      return;
    }
    const tip = inbox.read(req.body.id, purpose);
    if (!tip) missing(res);
    else res.json({ tip });
  });
  router.post('/acknowledge', (req, res) => {
    const receipt = inbox.acknowledge(req.body?.id);
    if (receipt === null) {
      res.status(409).json({ error: 'Revisa el aviso antes de confirmar su recepción.' });
    } else if (!receipt) missing(res);
    else res.json(receipt);
  });
  router.use((_error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    unavailable(res);
  });
  return router;
}
