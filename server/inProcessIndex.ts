import type { PreviewCenter } from '../src/types/sitedeck.ts';
import type { SourceRecord } from './sourcesStore.ts';
import type { VolunteerActivityRecord } from './volunteersStore.ts';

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
 * Lightweight humanitarian ontology inspired by auto-ontology-mcp.
 * Maps citizen plain-language words to canonical operational concepts in Ecuador.
 */
const ONTOLOGY_GROUPS: Array<{ concept: string; synonyms: string[] }> = [
  { concept: 'agua', synonyms: ['agua', 'botellon', 'sed', 'beber', 'potable', 'hidratacion', 'suero', 'galon', 'cisterna'] },
  { concept: 'alimentos', synonyms: ['comida', 'alimentos', 'viveres', 'enlatados', 'arroz', 'atun', 'leche', 'canasta', 'cocina', 'raciones', 'hambre'] },
  { concept: 'medicina', synonyms: ['medicina', 'remedios', 'insulina', 'fiebre', 'salud', 'doctor', 'hospital', 'primeros', 'auxilios', 'botiquin', 'vacuna', 'curitas'] },
  { concept: 'albergue', synonyms: ['albergue', 'refugio', 'dormir', 'carpa', 'colchon', 'colchoneta', 'cobija', 'frazada', 'techo', 'desalojados'] },
  { concept: 'logistica', synonyms: ['transporte', 'camioneta', '4x4', 'camion', 'flete', 'llevar', 'traslado', 'bodega', 'lancha', 'diesel', 'gasolina'] },
  { concept: 'ropa', synonyms: ['ropa', 'zapatos', 'botas', 'abrigo', 'poncho', 'impermeable', 'saco', 'panales', 'bebes'] },
  { concept: 'saneamiento', synonyms: ['aseo', 'higiene', 'jabon', 'cloro', 'toallas', 'repelente', 'desinfectante', 'bano', 'limpieza'] },
  { concept: 'rescate', synonyms: ['rescate', 'atrapado', 'inundacion', 'derrumbe', 'puente', 'via', 'cerrada', 'bomberos', 'emergencia', 'evacuacion'] },
  { concept: 'energia', synonyms: ['luz', 'energia', 'generador', 'linterna', 'pilas', 'bateria', 'cargador', 'solar', 'planta'] },
  { concept: 'conectividad', synonyms: ['internet', 'wifi', 'radio', 'senal', 'antena', 'comunicacion', 'starlink', 'telefono'] },
  { concept: 'veterinaria', synonyms: ['perro', 'gato', 'mascota', 'mascotas', 'animal', 'veterinario', 'croquetas'] },
  { concept: 'voluntarios', synonyms: ['voluntario', 'ayudar', 'tiempo', 'manos', 'turno', 'brigada', 'apoyo', 'pc', 'computador', 'celular', 'remoto'] },
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function expandQueryOntology(rawQuery: string): {
  tokens: string[];
  expandedTokens: string[];
  concepts: string[];
} {
  const tokens = normalize(rawQuery)
    .split(' ')
    .filter((t) => t.length >= 2);
  const expanded = new Set<string>(tokens);
  const concepts = new Set<string>();

  for (const group of ONTOLOGY_GROUPS) {
    const matched = tokens.some((tok) =>
      group.synonyms.some((syn) => syn === tok || syn.includes(tok) || tok.includes(syn))
    );
    if (matched) {
      concepts.add(group.concept);
      group.synonyms.forEach((syn) => expanded.add(syn));
    }
  }

  return {
    tokens,
    expandedTokens: Array.from(expanded),
    concepts: Array.from(concepts),
  };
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
  const provFilter = normalize(options?.province || '');
  const { tokens, expandedTokens, concepts } = expandQueryOntology(rawQuery);
  const totalIndexed = data.centers.length + data.sources.length + data.activities.length;

  if (tokens.length === 0) {
    return { query: rawQuery, expanded_concepts: [], total_indexed: totalIndexed, hits: [] };
  }

  const hits: SemanticSearchHit[] = [];

  for (const c of data.centers) {
    if (provFilter && normalize(c.province) !== provFilter) continue;
    const needsText = c.needs.map((n) => `${n.category} ${n.item_name} ${n.urgency}`).join(' ');
    const hay = normalize(`${c.name} ${c.province} ${c.canton} ${c.address_line} ${c.entity_type} ${c.sector} ${needsText}`);
    let score = 0;
    const matched = new Set<string>();

    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += 10;
        matched.add(tok);
      }
      if (normalize(c.province).includes(tok) || normalize(c.canton).includes(tok)) {
        score += 8;
      }
    }
    for (const exp of expandedTokens) {
      if (hay.includes(exp) && !matched.has(exp)) {
        score += 4;
        matched.add(exp);
      }
    }
    if (score > 0) {
      // Official hierarchy boost: State/Public first, then Private, NGO, Citizen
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
    if (provFilter && normalize(s.province) !== provFilter) continue;
    const hay = normalize(`${s.code} ${s.title} ${s.issuer_name} ${s.province} ${s.canton} ${s.items_summary} ${s.address_summary}`);
    let score = 0;
    const matched = new Set<string>();
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += 8;
        matched.add(tok);
      }
    }
    for (const exp of expandedTokens) {
      if (hay.includes(exp) && !matched.has(exp)) {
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
    if (provFilter && normalize(a.province) !== provFilter) continue;
    const hay = normalize(`${a.folio} ${a.volunteer_code} ${a.category} ${a.summary} ${a.province}`);
    let score = 0;
    const matched = new Set<string>();
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += 7;
        matched.add(tok);
      }
    }
    for (const exp of expandedTokens) {
      if (hay.includes(exp) && !matched.has(exp)) {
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
