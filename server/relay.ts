import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { parsePacket, RELAY_INFO, unpack, type Packet } from '../src/lib/relayPacket.ts';
import { submitQuickReport } from './quickReports.ts';

/**
 * Relevo: pedidos de ayuda que trae otra persona desde una zona sin señal (ver src/lib/relayPacket.ts).
 *
 * La llave sale de RELAY_PRIVATE_KEY. Para cambiarla, la anterior pasa a RELAY_PRIVATE_KEY_ANTERIOR:
 * los pedidos que ya van en camino se cerraron con ella.
 */
const MIN_SECRET = 32;

interface RelayKey { id: string; publicKey: Buffer; open: (p: Packet) => Buffer }

function deriveKey(secret: string): RelayKey {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(crypto.hkdfSync('sha256', secret, '', 'ayudaecuador:relevo:llave:v1', 32)));
  const publicKey = ecdh.getPublicKey();
  return {
    id: crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 8),
    publicKey,
    open: ({ header, ephemeral, sealed }) => {
      const okm = Buffer.from(crypto.hkdfSync('sha256', ecdh.computeSecret(ephemeral), header, RELAY_INFO, 44));
      const decipher = crypto.createDecipheriv('aes-256-gcm', okm.subarray(0, 32), okm.subarray(32)).setAAD(header);
      decipher.setAuthTag(sealed.subarray(-16));
      return Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    },
  };
}

function loadKey(raw: string | undefined): RelayKey | null {
  const secret = raw?.trim() ?? '';
  if (secret.length >= MIN_SECRET) return deriveKey(secret);
  if (secret) console.warn(`[relevo] La llave tiene menos de ${MIN_SECRET} caracteres y no se usa. Genera una con: openssl rand -hex 32`);
  return null;
}

const current = loadKey(process.env.RELAY_PRIVATE_KEY);
const keys = [current, ...(process.env.RELAY_PRIVATE_KEY_ANTERIOR ?? '').split(',').map(loadKey)].filter((k): k is RelayKey => k !== null);

/** `null` si el paquete está incompleto, alterado o cerrado con una llave que este servidor no tiene. */
async function open(digits: unknown) {
  const packet = await parsePacket(digits);
  const key = packet && keys.find((k) => k.id === packet.keyId);
  if (!packet || !key) return null;
  try {
    return unpack(key.open(packet));
  } catch {
    return null;
  }
}

export function createRelayRouter(limiter: RequestHandler): Router {
  const router = Router();

  /** La llave pública: el teléfono la guarda cuando tiene señal, para poder cerrar pedidos después. */
  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ key: current?.publicKey.toString('base64url') ?? null });
  });

  router.post('/', limiter, async (req, res) => {
    if (!current) {
      res.status(503).json({ error: 'Este servidor no recibe pedidos por relevo en este momento.' });
      return;
    }
    const opened = await open((req.body as { packet?: unknown } | undefined)?.packet);
    if (!opened) {
      res.status(422).json({ error: 'El código está incompleto o dañado.' });
      return;
    }
    try {
      const result = await submitQuickReport(opened.body, req.ip ?? '', opened.left);
      // Quien lo trae no recibe el código del pedido: es de la persona que lo escribió.
      if ('error' in result) res.status(422).json({ error: result.error });
      else res.json({ delivered: true });
    } catch (err) {
      console.error('[relevo]', (err as Error).message);
      res.status(503).json({ error: 'No pudimos guardar el pedido. Intenta otra vez en un momento.' });
    }
  });

  return router;
}
