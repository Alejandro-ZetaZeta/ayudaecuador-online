import { parseMediaFromFields, type FederatedMediaRef } from './federatedMedia';

export type PaquidermusSearchMode = 'hybrid' | 'keyword' | 'respaldo_sinonimos';

export interface PaquidermusResultCard {
  id: string;
  title: string;
  source: string;
  excerpt: string;
  mode: PaquidermusSearchMode;
  province?: string;
  canton?: string;
  verification?: string;
  updatedAt?: string;
  needs?: string;
  fields: Record<string, string>;
  media: FederatedMediaRef[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(rec: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return '';
}

export function detectPaquidermusMode(raw: unknown, fallback: PaquidermusSearchMode = 'keyword'): PaquidermusSearchMode {
  const rec = asRecord(raw);
  const candidates = [
    rec?.mode,
    rec?.search_mode,
    rec?.retrieval_mode,
    asRecord(rec?.meta)?.mode,
  ];
  for (const candidate of candidates) {
    if (candidate === 'hybrid' || candidate === 'keyword') return candidate;
  }
  const blob = JSON.stringify(raw ?? '').toLowerCase();
  if (blob.includes('hybrid')) return 'hybrid';
  if (blob.includes('"keyword"') || blob.includes('keyword')) return 'keyword';
  return fallback;
}

function parseLndBlocksFromText(raw: string): PaquidermusResultCard[] {
  const cards: PaquidermusResultCard[] = [];
  const regex = /@block\s+([^\n]+)\n([\s\S]*?)@@/g;
  let match: RegExpExecArray | null = regex.exec(raw);
  while (match !== null) {
    const headerId = match[1].trim();
    const fields: Record<string, string> = {};
    for (const line of match[2].split('\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key) fields[key] = val;
    }
    cards.push(cardFromFields(fields.id || headerId, fields, 'keyword'));
    match = regex.exec(raw);
  }
  return cards;
}

function cardFromFields(
  id: string,
  fields: Record<string, string>,
  mode: PaquidermusSearchMode
): PaquidermusResultCard {
  return {
    id,
    title: fields.nombre || fields.titulo || fields.name || fields.title || id,
    source: fields.fuente || fields.source || fields.source_uri || fields.entidad || 'Paquidermus',
    excerpt: fields.resumen || fields.text || fields.necesidades || fields.needs || '',
    mode,
    province: fields.provincia || fields.province,
    canton: fields.canton || fields.ciudad,
    verification: fields.estado_verificacion || fields.nivel_verificacion || fields.veredicto || fields.estado,
    updatedAt: fields.last_confirmed_at || fields.publicado_utc5 || fields.fecha,
    needs: fields.necesidades || fields.needs,
    fields,
    media: parseMediaFromFields(fields),
  };
}

function cardFromUnknown(item: unknown, mode: PaquidermusSearchMode, index: number): PaquidermusResultCard | null {
  if (typeof item === 'string') {
    const nested = parseLndBlocksFromText(item);
    if (nested.length === 1) return { ...nested[0], mode };
    if (item.trim()) {
      return {
        id: `texto-${index}`,
        title: item.trim().slice(0, 80),
        source: 'Paquidermus',
        excerpt: item.trim().slice(0, 280),
        mode,
        fields: {},
        media: [],
      };
    }
    return null;
  }
  const rec = asRecord(item);
  if (!rec) return null;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(rec)) {
    if (typeof value === 'string' || typeof value === 'number') fields[key] = String(value);
  }
  const id = readString(rec, ['id', 'block_id', 'slug', 'hash']) || `hit-${index}`;
  const card = cardFromFields(id, fields, mode);
  card.title = readString(rec, ['title', 'titulo', 'nombre', 'name', 'heading']) || card.title;
  card.source = readString(rec, ['source', 'fuente', 'source_uri', 'citation']) || card.source;
  card.excerpt = readString(rec, ['excerpt', 'summary', 'resumen', 'snippet', 'text', 'answer']) || card.excerpt;
  card.province = readString(rec, ['province', 'provincia']) || card.province;
  card.canton = readString(rec, ['canton', 'ciudad', 'city']) || card.canton;
  return card;
}

export function parsePaquidermusResult(raw: unknown, modeHint?: PaquidermusSearchMode): PaquidermusResultCard[] {
  const mode = modeHint || detectPaquidermusMode(raw);
  if (!raw) return [];
  if (typeof raw === 'string') {
    const blocks = parseLndBlocksFromText(raw);
    if (blocks.length > 0) return blocks.map((card) => ({ ...card, mode }));
    return [];
  }
  if (Array.isArray(raw)) {
    return raw
      .map((item, index) => cardFromUnknown(item, mode, index))
      .filter((card): card is PaquidermusResultCard => Boolean(card));
  }
  const rec = asRecord(raw);
  if (!rec) return [];

  for (const key of ['results', 'hits', 'blocks', 'items', 'matches']) {
    if (Array.isArray(rec[key])) {
      return parsePaquidermusResult(rec[key], mode);
    }
  }

  const textBlob = [rec.answer, rec.context, rec.summary, rec.text]
    .filter((value): value is string => typeof value === 'string')
    .join('\n');
  if (textBlob.includes('@block')) {
    return parseLndBlocksFromText(textBlob).map((card) => ({ ...card, mode }));
  }

  const single = cardFromUnknown(rec, mode, 0);
  if (single && (single.title || single.excerpt)) return [single];
  return [];
}

export function countPaquidermusBlocks(raw: unknown): number {
  return parsePaquidermusResult(raw).length;
}
