/**
 * Quita de una foto lo que no es imagen: ubicación (GPS), modelo del teléfono, fecha y comentarios.
 * El navegador ya la recodifica antes de enviarla; esto cubre a quien usa la API directamente.
 * No cambia los píxeles. Devuelve null si el archivo está mal formado: mejor rechazarlo que guardarlo sin revisar.
 */
export function withoutMetadata(body: Buffer, type: string): Buffer | null {
  try {
    if (type === 'image/jpeg') return cleanJpeg(body);
    if (type === 'image/png') return cleanPng(body);
    if (type === 'image/webp') return cleanWebp(body);
  } catch {
    // Un tamaño que apunta fuera del archivo
  }
  return null;
}

/** Se conservan JFIF, el perfil de color y el dato de Adobe que indica cómo leer los colores. */
function keepsJpegSegment(marker: number, content: Buffer): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe0) return content.toString('latin1', 0, 5) === 'JFIF\0';
  if (marker === 0xe2) return content.toString('latin1', 0, 12) === 'ICC_PROFILE\0';
  return marker === 0xee && content.toString('latin1', 0, 5) === 'Adobe';
}

function cleanJpeg(body: Buffer): Buffer | null {
  const parts = [body.subarray(0, 2)];
  let at = 2;
  let hasImage = false;
  while (at < body.length) {
    if (body[at] !== 0xff) return null;
    while (body[at + 1] === 0xff) at++;
    const marker = body[at + 1];
    // Lo que venga después del final (otra foto, un video) no se guarda
    if (marker === 0xd9) return hasImage ? Buffer.concat([...parts, body.subarray(at, at + 2)]) : null;
    const end = at + 2 + body.readUInt16BE(at + 2);
    if (end < at + 4 || end > body.length) return null;
    if (keepsJpegSegment(marker, body.subarray(at + 4, end))) parts.push(body.subarray(at, end));
    at = end;
    if (marker !== 0xda) continue;
    hasImage = true;
    // Datos de la imagen: siguen hasta la próxima marca que no sea un byte escapado ni un reinicio
    while (at < body.length && !(body[at] === 0xff && body[at + 1] !== 0 && !(body[at + 1] >= 0xd0 && body[at + 1] <= 0xd7))) at++;
    parts.push(body.subarray(end, at));
  }
  return null;
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs']);

function cleanPng(body: Buffer): Buffer | null {
  const parts = [body.subarray(0, 8)];
  for (let at = 8; at < body.length;) {
    const end = at + 12 + body.readUInt32BE(at);
    if (end > body.length) return null;
    const name = body.toString('latin1', at + 4, at + 8);
    if (PNG_KEEP.has(name)) parts.push(body.subarray(at, end));
    if (name === 'IEND') return Buffer.concat(parts);
    at = end;
  }
  return null;
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
const WEBP_EXIF_AND_XMP = 0b1100;

function cleanWebp(body: Buffer): Buffer | null {
  const parts: Buffer[] = [];
  const limit = 8 + body.readUInt32LE(4);
  if (limit > body.length) return null;
  for (let at = 12; at < limit;) {
    const size = body.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (end > limit) return null;
    const name = body.toString('latin1', at, at + 4);
    if (WEBP_KEEP.has(name)) {
      const chunk = Buffer.from(body.subarray(at, end));
      if (name === 'VP8X') chunk[8] &= ~WEBP_EXIF_AND_XMP;
      parts.push(chunk);
    }
    at = end;
  }
  if (!parts.length) return null;
  const head = Buffer.from(body.subarray(0, 12));
  head.writeUInt32LE(4 + parts.reduce((sum, part) => sum + part.length, 0), 4);
  return Buffer.concat([head, ...parts]);
}
