import type { PreviewCenter } from '../src/types/sitedeck.ts';
import type { SourceRecord } from './sourcesStore.ts';
import type { VolunteerActivityRecord } from './volunteersStore.ts';
import {
  expandQueryOntology,
  haystackHasTerm,
  normalizeOntologyText,
} from '../src/lib/humanitarianOntology.ts';

export { expandQueryOntology };

export interface SemanticSearchHit {
  kind: 'center' | 'source' | 'activity';
  id: string;
  title: string;
  subtitle: string;
  province: string;
  sector_or_tier: string;
  score: number;
  matched_terms: string[];
  expanded_concepts: string[];
  href_hash?: string;
}

/**
 * In-process zero-daemon search index inspired by zvec's embedded SQLite-for-vectors philosophy.
 * Runs cleanly on Node.js / cPanel / Cloud Run with zero background services or native addons.
 */
export function searchInProcess(
  rawQuery: string,
  data: {
    centers: PreviewCenter[];
    sources: SourceRecord[];
    activities: VolunteerActivityRecord[];
  },
  options?: { limit?: number; province?: string }
): {
  query: string;
  expanded_concepts: string[];
  total_indexed: number;
  hits: SemanticSearchHit[];
} {
  const limit = Math.max(1, Math.min(40, options?.limit || 18));
  const provFilter = normalizeOntologyText(options?.province || '');
  const { tokens, expandedTokens, concepts } = expandQueryOntology(rawQuery);
  const totalIndexed = data.centers.length + data.sources.length + data.activities.length;

  if (tokens.length === 0) {
    return { query: rawQuery, expanded_concepts: [], total_indexed: totalIndexed, hits: [] };
  }

  const hits: SemanticSearchHit[] = [];

  for (const c of data.centers) {
    if (provFilter && normalizeOntologyText(c.province) !== provFilter) continue;
    const needsText = c.needs.map((n) => `${n.category} ${n.item_name} ${n.urgency}`).join(' ');
    const items = c.accepted_items?.join(' ') || '';
    const hay = `${c.name} ${c.province} ${c.canton} ${c.address_line} ${c.entity_type} ${c.sector} ${needsText} ${items}`;
    let score = 0;
    const matched = new Set<string>();

    for (const tok of tokens) {
      if (haystackHasTerm(hay, tok)) {
        score += 10;
        matched.add(tok);
      }
      if (haystackHasTerm(c.province, tok) || haystackHasTerm(c.canton, tok)) {
        score += 8;
      }
    }
    for (const exp of expandedTokens) {
      if (haystackHasTerm(hay, exp) && !matched.has(exp)) {
        score += 4;
        matched.add(exp);
      }
    }
    if (score > 0) {
      const hierarchyBoost = c.sector === 'publico' ? 6 : c.sector === 'privado' ? 3 : c.sector === 'ong' ? 2 : 0;
      const criticalBoost = c.needs.some((n) => n.urgency === 'critica') ? 3 : 0;
      hits.push({
        kind: 'center',
        id: c.slug,
        title: c.name,
        subtitle: `${c.canton} · ${c.address_line}`,
        province: c.province,
        sector_or_tier: c.sector === 'publico' ? 'Oficial / Estado' : c.sector,
        score: score + hierarchyBoost + criticalBoost,
        matched_terms: Array.from(matched).slice(0, 6),
        expanded_concepts: concepts,
        href_hash: `#centro-${encodeURIComponent(c.slug)}`,
      });
    }
  }

  for (const s of data.sources) {
    if (provFilter && normalizeOntologyText(s.province) !== provFilter) continue;
    const hay = `${s.code} ${s.title} ${s.issuer_name} ${s.province} ${s.canton} ${s.items_summary} ${s.address_summary}`;
    let score = 0;
    const matched = new Set<string>();
    for (const tok of tokens) {
      if (haystackHasTerm(hay, tok)) {
        score += 8;
        matched.add(tok);
      }
    }
    for (const exp of expandedTokens) {
      if (haystackHasTerm(hay, exp) && !matched.has(exp)) {
        score += 3;
        matched.add(exp);
      }
    }
    if (score > 0) {
      const trustBoost = s.verification_status === 'verificada' ? 5 : 0;
      hits.push({
        kind: 'source',
        id: s.code,
        title: s.title,
        subtitle: `${s.issuer_name} · ${s.verification_status}`,
        province: s.province,
        sector_or_tier: `Nivel ${s.trust_tier}`,
        score: score + trustBoost,
        matched_terms: Array.from(matched).slice(0, 6),
        expanded_concepts: concepts,
        href_hash: `#fuente-${encodeURIComponent(s.code)}`,
      });
    }
  }

  for (const a of data.activities) {
    if (provFilter && normalizeOntologyText(a.province) !== provFilter) continue;
    const hay = `${a.folio} ${a.volunteer_code} ${a.category} ${a.summary} ${a.province}`;
    let score = 0;
    const matched = new Set<string>();
    for (const tok of tokens) {
      if (haystackHasTerm(hay, tok)) {
        score += 7;
        matched.add(tok);
      }
    }
    for (const exp of expandedTokens) {
      if (haystackHasTerm(hay, exp) && !matched.has(exp)) {
        score += 2.5;
        matched.add(exp);
      }
    }
    if (score > 0) {
      hits.push({
        kind: 'activity',
        id: a.folio,
        title: `${a.folio} — ${a.category}`,
        subtitle: `${a.volunteer_display_name} · ${a.hours} h · ${a.status}`,
        province: a.province,
        sector_or_tier: a.worker_kind,
        score,
        matched_terms: Array.from(matched).slice(0, 6),
        expanded_concepts: concepts,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return {
    query: rawQuery,
    expanded_concepts: concepts,
    total_indexed: totalIndexed,
    hits: hits.slice(0, limit),
  };
}
