import {
  getInternalRecordById, validateSafeImageDataUrl,
} from './reunificationStore.ts';

type PetCase = NonNullable<ReturnType<typeof getInternalRecordById>>;

export function petAiEnabled(): boolean {
  return process.env.PHASE2_AI_ENABLED?.trim().toLowerCase() === 'true' && Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function availablePet(record: PetCase): boolean {
  return record.subject_kind === 'pet' && !record.is_minor
    && (record.status === 'active' || record.status === 'potential_match')
    && Date.parse(record.expires_at) > Date.now();
}

// Solo salen términos de este vocabulario. Una descripción puede contener datos
// de contacto incluso si el reportante no usó el campo reservado para ellos.
const petTraits = new Set([
  'perro', 'perra', 'gato', 'gata', 'canino', 'felino', 'conejo', 'ave', 'loro',
  'macho', 'hembra', 'cachorro', 'cachorra', 'adulto', 'adulta', 'mestizo', 'mestiza',
  'pequeño', 'pequeña', 'mediano', 'mediana', 'grande', 'largo', 'corto', 'rizado',
  'negro', 'negra', 'blanco', 'blanca', 'azul', 'verde', 'amarillo', 'amarilla', 'gris',
  'rojo', 'roja', 'rosado', 'rosa', 'café', 'marrón', 'dorado', 'dorada', 'canela', 'caramelo',
  'atigrado', 'atigrada', 'moteado', 'mancha', 'manchas', 'rayas', 'pecho', 'pata', 'patas',
  'caídas', 'erguidas', 'orejas', 'cola', 'curva', 'arnés', 'placa', 'lazo', 'pañuelo',
]);

export function petSignals(record: PetCase): string[] {
  const text = [
    record.species_or_profile, record.physical_description, record.distinctive_marks, record.clothing_or_collar,
  ].join(' ').normalize('NFC').toLowerCase();
  const terms = new Set(text.match(/\p{L}+/gu) ?? []);
  // Orden fijo para no transmitir fragmentos de la frase original.
  return Array.from(petTraits).filter(word => terms.has(word));
}

// El navegador recodifica en JPEG, pero algunos navegadores incluyen además
// perfiles ICC. Retiramos todos los segmentos de aplicación y los comentarios
// antes de la primera imagen. Solo se aceptan JPEG secuenciales de un barrido.
export function reviewedPetImage(raw: unknown) {
  if (typeof raw !== 'string') return null;
  const file = validateSafeImageDataUrl(raw);
  if (!file.valid || file.mime_type !== 'image/jpeg' || !file.base64) return null;
  const bytes = Buffer.from(file.base64, 'base64');
  if (bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
  const parts = [bytes.subarray(0, 2)];
  let hasFrame = false;
  let cursor = 2;
  while (cursor + 4 <= bytes.length - 2) {
    if (bytes[cursor] !== 0xff) return null;
    const marker = bytes[cursor + 1];
    const size = bytes.readUInt16BE(cursor + 2);
    const end = cursor + 2 + size;
    if (size < 2 || end > bytes.length - 2) return null;
    if (marker === 0xda) {
      if (!hasFrame || end >= bytes.length - 2) return null;
      // Después del inicio del barrido solo se admiten bytes escapados y reinicios.
      for (let i = end; i < bytes.length - 2; i++) {
        if (bytes[i] !== 0xff) continue;
        const code = bytes[++i];
        if (code !== 0 && (code < 0xd0 || code > 0xd7)) return null;
      }
      parts.push(bytes.subarray(cursor));
      return { type: 'image' as const, mime_type: file.mime_type, data: Buffer.concat(parts).toString('base64') };
    }
    if (marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) {
      if (![0xc0, 0xc4, 0xdb, 0xdd].includes(marker)) return null;
      if (marker === 0xc0) hasFrame = true;
      parts.push(bytes.subarray(cursor, end));
    }
    cursor = end;
  }
  return null;
}

export function signalList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string')
    .slice(0, 6).map(item => item.trim().slice(0, 180));
}
