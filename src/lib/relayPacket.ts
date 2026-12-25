/**
 * Relevo: un pedido de ayuda escrito sin señal sale en el teléfono de otra persona, dentro de un QR.
 * Lo usan la web, que cierra el paquete, y el servidor, que lo abre. Quien lo lleva no puede leerlo.
 *
 * Paquete: versión (1) + huella de la llave (4) + marca del pedido (6) + llave de un solo uso (33) + datos cifrados + suma (4).
 * Cifrado: ECDH P-256, HKDF-SHA256 y AES-256-GCM, los del navegador.
 */
export const RELAY_HASH = 'relevo-';
export const RELAY_INFO = 'ayudaecuador:relevo:v1';
export const HEADER = 44;
const VERSION = 1;
const SEAL = 16;
const SUM = 4;
/** Con esto el QR tiene 97 cuadritos por lado: hasta ahí se lee con una cámara mala. */
const MAX_TEXT = 700;
/** Al menos una llave completa, los datos más cortos posibles y la suma. */
const MIN_BYTES = HEADER + SEAL + 1 + SUM;

/** Números y no letras: el QR los guarda en mucho menos espacio. Cada 7 bytes son 17 números. */
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17];
const digitsFor = (bytes: number) => Math.floor(bytes / 7) * 17 + DIGITS[bytes % 7];
export const MAX_DIGITS = digitsFor(HEADER + MAX_TEXT + SEAL + SUM);

type Bytes = Uint8Array<ArrayBuffer>;

export function bytesToDigits(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 7) {
    const part = bytes.subarray(i, i + 7);
    out += part.reduce((n, b) => n * 256n + BigInt(b), 0n).toString().padStart(DIGITS[part.length], '0');
  }
  return out;
}

export function digitsToBytes(digits: string): Bytes | null {
  if (!/^\d*$/.test(digits)) return null;
  const rest = DIGITS.indexOf(digits.length % 17);
  if (rest < 0) return null;
  const out = new Uint8Array(Math.floor(digits.length / 17) * 7 + rest);
  for (let i = 0, at = 0; i < digits.length; i += 17, at += 7) {
    let n = BigInt(digits.slice(i, i + 17));
    for (let j = Math.min(at + 7, out.length) - 1; j >= at; j--, n >>= 8n) out[j] = Number(n & 255n);
    if (n) return null;
  }
  return out;
}

const text = new TextEncoder();
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const sha256 = async (data: Bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Suma de control: si la cámara cortó el enlace, se sabe en ese momento y se puede escanear otra vez. */
export const checksum = async (data: Bytes) => (await sha256(data)).subarray(0, SUM);
export const keyId = async (publicKey: Bytes) => (await sha256(publicKey)).subarray(0, 4);

export interface Packet { keyId: string; tag: string; header: Bytes; ephemeral: Bytes; sealed: Bytes }

/** Separa las partes sin abrir nada. `null` si el código está incompleto, alterado o no es de aquí. */
export async function parsePacket(digits: unknown): Promise<Packet | null> {
  if (typeof digits !== 'string' || digits.length > MAX_DIGITS) return null;
  const bytes = digitsToBytes(digits);
  if (!bytes || bytes.length < MIN_BYTES || bytes[0] !== VERSION) return null;
  const body = bytes.slice(0, -SUM);
  if (hex(await checksum(body)) !== hex(bytes.subarray(-SUM))) return null;
  return {
    keyId: hex(body.subarray(1, 5)), tag: hex(body.subarray(5, 11)),
    header: body.slice(0, HEADER), ephemeral: body.slice(11, HEADER), sealed: body.slice(HEADER),
  };
}

/** Lo que el formulario guarda en el teléfono. Las fotos no viajan: no caben en un QR. */
export interface RelayRequest {
  topic: string; province: string; place: string; details: string; phone: string;
  latitude?: number | null; longitude?: number | null;
  idempotency_key: string; written_at: string; photos: unknown[];
  /** Las copias guardadas por versiones anteriores no dicen qué aviso se aceptó. */
  lopdp_consent_accepted: boolean; lopdp_consent_version?: string;
}

type Row = [string, string, string, string, string, number | null, number | null, string, number, 0 | 1, string, number, 0 | 1];
const point = (n?: number | null) => (typeof n === 'number' ? Math.round(n * 1e5) / 1e5 : null);

/** Los datos en orden y sin nombres, para que ocupen menos. Si no caben, se recorta el detalle, nunca el lugar ni el teléfono. */
function pack(r: RelayRequest): { data: Bytes; cut: boolean } {
  let details = [...r.details.trim()];
  for (let cut = false; ; cut = true) {
    const row: Row = [
      r.topic, r.province, r.place, details.join('') + (cut ? '…' : ''), r.phone, point(r.latitude), point(r.longitude),
      r.idempotency_key, Math.round(Date.parse(r.written_at) / 1000), r.lopdp_consent_accepted ? 1 : 0, r.lopdp_consent_version ?? '',
      r.photos.length, cut ? 1 : 0,
    ];
    const data = text.encode(JSON.stringify(row));
    if (data.length <= MAX_TEXT) return { data, cut };
    if (!details.length) throw new Error('El pedido no cabe en un código.');
    details = details.slice(0, -Math.ceil((data.length - MAX_TEXT) / 4));
  }
}

/** Lo contrario de `pack`: el mismo cuerpo que envía el formulario, y lo que se quedó en el teléfono. */
export function unpack(data: Uint8Array): { body: Record<string, unknown>; left: { photos: number; cut: boolean } } | null {
  try {
    const row = JSON.parse(new TextDecoder().decode(data)) as Row;
    if (!Array.isArray(row) || row.length !== 13) return null;
    const [topic, province, place, details, phone, latitude, longitude, idempotency_key, written, consent, version, photos, cut] = row;
    if (!Number.isFinite(written) || Math.abs(written) > 1e11 || !Number.isInteger(photos) || photos < 0) return null;
    return {
      body: {
        kind: 'ayuda', topic, province, place, details, phone, latitude, longitude, idempotency_key,
        written_at: new Date(written * 1000).toISOString(), lopdp_consent_accepted: consent === 1, lopdp_consent_version: version,
      },
      left: { photos: Math.min(photos, 99), cut: cut === 1 },
    };
  } catch {
    return null;
  }
}

const fromBase64Url = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Cierra el pedido para el servidor. Solo su llave privada lo abre: ni este teléfono puede volver a leerlo. */
export async function sealRequest(serverKey: string, request: RelayRequest): Promise<{ packet: string; cut: boolean }> {
  const { data, cut } = pack(request);
  const raw = fromBase64Url(serverKey);
  const curve = { name: 'ECDH', namedCurve: 'P-256' } as const;
  const theirs = await crypto.subtle.importKey('raw', raw, curve, false, []);
  const once = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
  const point65 = new Uint8Array(await crypto.subtle.exportKey('raw', once.publicKey));
  const ephemeral = join(new Uint8Array([2 + (point65[64] & 1)]), point65.subarray(1, 33));
  const tag = (await sha256(text.encode(`relevo:${request.idempotency_key}`))).subarray(0, 6);
  const header = join(new Uint8Array([VERSION]), await keyId(raw), tag, ephemeral);

  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, once.privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const okm = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: header, info: text.encode(RELAY_INFO) }, base, 352);
  const key = await crypto.subtle.importKey('raw', okm.slice(0, 32), 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: okm.slice(32), additionalData: header }, key, data));
  const body = join(header, sealed);
  return { packet: bytesToDigits(join(body, await checksum(body))), cut };
}
