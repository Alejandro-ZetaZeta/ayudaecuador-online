import crypto from 'node:crypto';

/**
 * Cifrado en disco (AES-256-GCM) de pedidos, fotos y solicitudes de derechos.
 *
 * La clave sale de LOPDP_HMAC_KEY. Para cambiarla, la anterior pasa a
 * LOPDP_HMAC_KEY_ANTERIOR: así lo ya guardado se sigue leyendo.
 * Formato: "AYC1" + huella de la clave (8) + iv (12) + sello (16) + datos.
 */
const MAGIC = Buffer.from('AYC1');
const HEAD = MAGIC.length + 8 + 12 + 16;

interface Key { id: Buffer; secret: Buffer }

function deriveKey(raw: string): Key {
  const secret = Buffer.from(crypto.hkdfSync('sha256', raw, '', 'ayudaecuador:archivos:v1', 32));
  return { secret, id: crypto.createHash('sha256').update(secret).digest().subarray(0, 8) };
}

const current = process.env.LOPDP_HMAC_KEY?.trim() ? deriveKey(process.env.LOPDP_HMAC_KEY.trim()) : null;
const keys = [
  current,
  ...(process.env.LOPDP_HMAC_KEY_ANTERIOR ?? '').split(',').map((k) => k.trim()).filter(Boolean).map(deriveKey),
].filter((k): k is Key => k !== null);

export const encryptionEnabled = current !== null;

/** El archivo está cifrado con una clave que este servidor no tiene. */
export class UnreadableFileError extends Error {}

export const isSealed = (data: Buffer): boolean => data.length >= HEAD && data.subarray(0, 4).equals(MAGIC);

/** ¿Falta cifrarlo, o está cifrado con una clave anterior que sí tenemos? */
export function needsSealing(data: Buffer): boolean {
  if (!current) return false;
  if (!isSealed(data)) return true;
  const id = data.subarray(4, 12);
  return !id.equals(current.id) && keys.some((k) => k.id.equals(id));
}

/** `name` queda atado al contenido: un archivo cifrado no se puede hacer pasar por otro. */
export function seal(name: string, plain: Buffer): Buffer {
  if (!current) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', current.secret, iv).setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, current.id, iv, cipher.getAuthTag(), body]);
}

/** Los archivos de versiones anteriores, sin cifrar, se devuelven tal cual. */
export function unseal(name: string, data: Buffer): Buffer {
  if (!isSealed(data)) return data;
  const key = keys.find((k) => k.id.equals(data.subarray(4, 12)));
  if (!key) throw new UnreadableFileError(`${name} está cifrado con otra clave. Revisa LOPDP_HMAC_KEY y LOPDP_HMAC_KEY_ANTERIOR.`);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key.secret, data.subarray(12, 24)).setAAD(Buffer.from(name));
    decipher.setAuthTag(data.subarray(24, HEAD));
    return Buffer.concat([decipher.update(data.subarray(HEAD)), decipher.final()]);
  } catch {
    throw new UnreadableFileError(`${name} está dañado o fue alterado.`);
  }
}
