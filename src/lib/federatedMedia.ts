export interface FederatedMediaRef {
  url: string;
  thumb_url?: string;
  caption?: string;
  source?: string;
  relevance?: number;
}

export function isSafeMediaUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/pwa-')) return true;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

export function collectFederatedMedia(input: {
  media?: FederatedMediaRef[] | null;
  photos?: FederatedMediaRef[] | null;
}): FederatedMediaRef[] {
  const raw = [...(input.media || []), ...(input.photos || [])];
  const seen = new Set<string>();
  const collected: FederatedMediaRef[] = [];
  for (const item of raw) {
    if (!item || !isSafeMediaUrl(item.url)) continue;
    const key = item.url.trim();
    if (seen.has(key)) continue;
    seen.add(key);
    collected.push({
      url: key,
      thumb_url: isSafeMediaUrl(item.thumb_url) ? item.thumb_url : undefined,
      caption: item.caption?.trim() || undefined,
      source: item.source?.trim() || undefined,
      relevance: typeof item.relevance === 'number' ? item.relevance : undefined,
    });
  }
  return collected.sort((a, b) => (b.relevance ?? 0) - (a.relevance ?? 0));
}

export function parseMediaFromFields(fields: Record<string, string>): FederatedMediaRef[] {
  const url = fields.media_url || fields.foto || fields.photo_url || fields.photos;
  if (!url) return [];
  return collectFederatedMedia({
    media: [
      {
        url,
        thumb_url: fields.thumb_url || fields.media_thumb,
        caption: fields.media_caption || fields.caption,
        source: fields.media_source || fields.fuente,
        relevance: fields.media_relevance ? Number(fields.media_relevance) : 1,
      },
    ],
  });
}

export function serializeMediaFields(media: FederatedMediaRef[] | undefined): string[] {
  const first = collectFederatedMedia({ media })[0];
  if (!first) return [];
  const lines = [`media_url: ${first.url}`];
  if (first.thumb_url) lines.push(`thumb_url: ${first.thumb_url}`);
  if (first.caption) lines.push(`media_caption: ${first.caption}`);
  if (first.source) lines.push(`media_source: ${first.source}`);
  if (typeof first.relevance === 'number') lines.push(`media_relevance: ${first.relevance}`);
  return lines;
}
