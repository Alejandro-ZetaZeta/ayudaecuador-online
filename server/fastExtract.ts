import crypto from 'node:crypto';
import { redactSensitiveData } from './sourcesStore.ts';

export interface FastExtractResult {
  title: string;
  description: string;
  author: string | null;
  published_at: string | null;
  canonical_url: string | null;
  language: string | null;
  excerpt: string;
  blocks: string[];
  word_count: number;
  content_sha256: string;
  redacted_flags: string[];
  detected_needs: string[];
  detected_provinces: string[];
  lnd_block: string;
  extractor: 'fast-extract-pure-ts';
}

const NEED_KEYWORDS: Array<{ category: string; terms: string[] }> = [
  { category: 'agua', terms: ['agua', 'botellon', 'botellón', 'potable', 'hidratacion', 'hidratación', 'suero'] },
  { category: 'alimentos', terms: ['alimento', 'comida', 'enlatado', 'arroz', 'viveres', 'víveres', 'racion', 'ración', 'canasta'] },
  { category: 'medicina', terms: ['medicina', 'medicamento', 'insulina', 'antibiotico', 'antibiótico', 'fiebre', 'salud', 'medico', 'médico', 'botiquin', 'botiquín'] },
  { category: 'higiene_saneamiento', terms: ['pañal', 'panal', 'toalla', 'aseo', 'higiene', 'jabon', 'jabón', 'cloro', 'repelente'] },
  { category: 'ropa_albergue', terms: ['ropa', 'cobija', 'colchon', 'colchón', 'colchoneta', 'carpa', 'toldo', 'albergue', 'refugio', 'frazada'] },
  { category: 'logistica_transporte', terms: ['4x4', 'camioneta', 'camion', 'camión', 'transporte', 'lancha', 'helicoptero', 'helicóptero', 'flete', 'combustible'] },
  { category: 'rescate', terms: ['rescate', 'atrapado', 'evacuacion', 'evacuación', 'derrumbe', 'puente', 'via cerrada', 'vía cerrada', 'inundacion', 'inundación'] },
  { category: 'energia_conectividad', terms: ['generador', 'energia', 'energía', 'linterna', 'bateria', 'batería', 'radio', 'internet', 'senal', 'señal'] },
  { category: 'mascotas_veterinaria', terms: ['mascota', 'perro', 'gato', 'veterinari', 'croqueta', 'animal'] },
];

const ECUADOR_PROVINCE_TERMS = [
  'Azuay', 'Bolívar', 'Cañar', 'Carchi', 'Chimborazo', 'Cotopaxi', 'El Oro',
  'Esmeraldas', 'Galápagos', 'Guayas', 'Imbabura', 'Loja', 'Los Ríos', 'Manabí',
  'Morona Santiago', 'Napo', 'Orellana', 'Pastaza', 'Pichincha', 'Santa Elena',
  'Santo Domingo', 'Sucumbíos', 'Tungurahua', 'Zamora Chinchipe',
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

/*
 * El HTML viene de cualquiera. Todo se lee en una sola pasada: ninguna búsqueda vuelve a empezar desde
 * cada etiqueta abierta, porque una página hecha a propósito dejaría el servidor detenido.
 */
type Attributes = Record<string, string>;

function readTags(html: string, tag: string): Attributes[] {
  const tags: Attributes[] = [];
  for (const [, raw] of html.matchAll(new RegExp(`<${tag}\\b([^<>]*)>`, 'gi'))) {
    const attributes: Attributes = {};
    for (const [, name, quoted, single] of raw.slice(0, 2000).matchAll(/([a-z:-]{1,30})=(?:"([^"]*)"|'([^']*)')/gi)) {
      attributes[name.toLowerCase()] ??= quoted ?? single;
    }
    tags.push(attributes);
    if (tags.length === 300) break;
  }
  return tags;
}

/** Lo que hay entre la primera etiqueta de apertura y su cierre. */
function readElement(html: string, tag: string): string | null {
  const open = new RegExp(`<${tag}\\b[^<>]*>`, 'i').exec(html);
  if (!open) return null;
  const rest = html.slice(open.index + open[0].length);
  const end = rest.search(new RegExp(`</${tag}>`, 'i'));
  return end < 0 ? null : rest.slice(0, end);
}

function dropComments(html: string): string {
  let out = '';
  let from = 0;
  for (;;) {
    const start = html.indexOf('<!--', from);
    const end = start < 0 ? -1 : html.indexOf('-->', start + 4);
    if (end < 0) return out + html.slice(from);
    out += `${html.slice(from, start)} `;
    from = end + 3;
  }
}

function dropElements(html: string, tags: string[]): string {
  const open = new RegExp(`<(${tags.join('|')})\\b[^<>]*>`, 'gi');
  const unclosed = new Set<string>();
  let out = '';
  let from = 0;
  for (let match = open.exec(html); match; match = open.exec(html)) {
    const tag = match[1].toLowerCase();
    if (unclosed.has(tag)) continue;
    const close = new RegExp(`</${tag}>`, 'gi');
    close.lastIndex = open.lastIndex;
    if (!close.exec(html)) {
      unclosed.add(tag);
      continue;
    }
    out += `${html.slice(from, match.index)} `;
    from = close.lastIndex;
    open.lastIndex = from;
  }
  return out + html.slice(from);
}

function firstText(candidates: Array<string | null | undefined>): string | null {
  for (const raw of candidates) {
    const cleaned = raw ? decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim() : '';
    if (cleaned) return cleaned.slice(0, 320);
  }
  return null;
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Pure TypeScript, zero-browser HTML & plain-text extractor inspired by webxtract.
 * Strips noisy markup, extracts semantic metadata + main content blocks, redacts
 * Ecuadorian PII (phones, C.I., bank accounts), and returns a SHA-256 fingerprint + .lnd block.
 */
export function extractCleanDocument(rawInput: string, sourceUrl?: string | null): FastExtractResult {
  const input = rawInput.slice(0, 120_000);
  const looksLikeHtml = /<(html|head|body|article|main|p|div|h1|h2|meta|title)\b/i.test(input);

  const metas = looksLikeHtml ? readTags(input, 'meta') : [];
  const meta = (key: string) =>
    metas.find((m) => (m.property ?? m.name)?.toLowerCase() === key && m.content)?.content;

  const rawTitle = looksLikeHtml
    ? firstText([meta('og:title'), readElement(input, 'title'), readElement(input, 'h1')])
    : null;
  const rawDesc = firstText([meta('og:description'), meta('description')]);
  const author = firstText([meta('author'), meta('article:author')]);
  const publishedAt = looksLikeHtml
    ? firstText([
        meta('article:published_time'),
        meta('pubdate'),
        readTags(input, 'time').find((t) => t.datetime)?.datetime,
      ])
    : null;
  const canonicalUrl =
    (looksLikeHtml &&
      firstText([
        readTags(input, 'link').find((l) => l.rel?.toLowerCase() === 'canonical')?.href,
        meta('og:url'),
      ])) ||
    sourceUrl?.trim() ||
    null;
  const language = looksLikeHtml ? firstText([readTags(input, 'html')[0]?.lang]) : 'es';

  let bodyText = input;
  if (looksLikeHtml) {
    // Prefer <article> or <main> if present and substantial
    const main = readElement(input, 'article') ?? readElement(input, 'main');
    if (main && main.length > 120) bodyText = main;

    bodyText = dropElements(dropComments(bodyText), [
      'script', 'style', 'noscript', 'svg', 'iframe', 'form', 'nav', 'header', 'footer', 'aside',
    ])
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/blockquote)\b[^<>]*>/gi, '\n')
      .replace(/<[^<>]+>/g, ' ');
    bodyText = decodeHtmlEntities(bodyText);
  }

  const rawBlocks = bodyText
    .split(/\n+/)
    .map((line) => line.replace(/[ \t\r]+/g, ' ').trim())
    .filter((line) => line.length >= 18);

  const seen = new Set<string>();
  const dedupBlocks: string[] = [];
  const allFlags = new Set<string>();

  for (const block of rawBlocks) {
    const clean = redactSensitiveData(block);
    clean.flags.forEach((f) => allFlags.add(f));
    const key = normalizeText(clean.sanitized).slice(0, 90);
    if (!seen.has(key) && dedupBlocks.length < 40) {
      seen.add(key);
      dedupBlocks.push(clean.sanitized.slice(0, 800));
    }
  }

  if (dedupBlocks.length === 0) {
    const fallback = redactSensitiveData(bodyText.replace(/\s+/g, ' ').trim());
    fallback.flags.forEach((f) => allFlags.add(f));
    if (fallback.sanitized) {
      dedupBlocks.push(fallback.sanitized.slice(0, 800));
    }
  }

  const cleanTitle = redactSensitiveData(
    (rawTitle || dedupBlocks[0] || 'Documento extraído').replace(/<[^<>]+>/g, '').slice(0, 140)
  );
  cleanTitle.flags.forEach((f) => allFlags.add(f));

  const cleanDesc = redactSensitiveData((rawDesc || dedupBlocks[0] || '').slice(0, 280));
  cleanDesc.flags.forEach((f) => allFlags.add(f));

  const joined = dedupBlocks.join('\n');
  const normJoined = normalizeText(`${cleanTitle.sanitized} ${joined}`);

  const detectedNeeds = NEED_KEYWORDS
    .filter((k) => k.terms.some((t) => normJoined.includes(normalizeText(t))))
    .map((k) => k.category);

  const detectedProvinces = ECUADOR_PROVINCE_TERMS.filter((prov) =>
    normJoined.includes(normalizeText(prov))
  );

  const wordCount = joined
    .split(/\s+/)
    .filter(Boolean).length;

  const contentSha256 = crypto
    .createHash('sha256')
    .update(`${cleanTitle.sanitized}|${canonicalUrl || ''}|${joined}`, 'utf8')
    .digest('hex');

  const safeSlug = contentSha256.slice(0, 12);
  const lndLines = [
    `@claim extract-${safeSlug}`,
    `text: ${cleanTitle.sanitized}`,
    'certainty: Quarantined',
    `hash: ${safeSlug}`,
    canonicalUrl ? `url: ${canonicalUrl}` : 'url: entrada_manual',
    `sha256: ${contentSha256}`,
    `palabras: ${wordCount}`,
    detectedProvinces.length ? `provincias: ${detectedProvinces.join(', ')}` : 'provincias: por_confirmar',
    detectedNeeds.length ? `necesidades_detectadas: ${detectedNeeds.join(', ')}` : 'necesidades_detectadas: ninguna_detectada',
    allFlags.size ? `pii_redactada: ${Array.from(allFlags).join(', ')}` : 'pii_redactada: no_detectada',
    `extracto: ${cleanDesc.sanitized.slice(0, 240)}`,
    '@@',
  ];

  return {
    title: cleanTitle.sanitized,
    description: cleanDesc.sanitized,
    author,
    published_at: publishedAt,
    canonical_url: canonicalUrl,
    language,
    excerpt: cleanDesc.sanitized.slice(0, 260),
    blocks: dedupBlocks,
    word_count: wordCount,
    content_sha256: contentSha256,
    redacted_flags: Array.from(allFlags),
    detected_needs: detectedNeeds,
    detected_provinces: detectedProvinces,
    lnd_block: lndLines.join('\n'),
    extractor: 'fast-extract-pure-ts',
  };
}
