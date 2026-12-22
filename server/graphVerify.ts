import {
  listOntologyEdges,
  updateEdgeDataVerification,
  type DataVerificationStatus,
  type OntologyEdge,
} from './ontologyRegistry.ts';
import { normalizeTerm } from './naming.ts';

export interface GraphVerifyItem {
  code: string;
  category: string;
  province: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface DuplicateCodeHit {
  code: string;
  count: number;
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (n: number) => (n * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function classifyMatchRate(rate: number): DataVerificationStatus {
  if (rate >= 0.95) return 'verified';
  if (rate >= 0.5) return 'weak';
  return 'rejected';
}

export function computeEdgeMatchRate(edge: OntologyEdge, itemsByCode: Map<string, GraphVerifyItem>): number {
  const from = itemsByCode.get(edge.from_code);
  const to = itemsByCode.get(edge.to_code);
  if (!from || !to) return 0;

  let score = 0;
  const fromProv = normalizeTerm(from.province);
  const toProv = normalizeTerm(to.province);
  const fromCity = normalizeTerm(from.city);
  const toCity = normalizeTerm(to.city);

  if (fromProv && toProv && fromProv === toProv && fromProv !== 'por confirmar' && fromProv !== 'nacional') {
    score += 0.7;
  }
  if (fromCity && toCity && fromCity === toCity && fromCity !== 'por confirmar') {
    score += 0.25;
  }
  if (
    typeof from.latitude === 'number' &&
    typeof from.longitude === 'number' &&
    typeof to.latitude === 'number' &&
    typeof to.longitude === 'number'
  ) {
    const km = haversineKm(from.latitude, from.longitude, to.latitude, to.longitude);
    if (km <= 15) score += 0.05;
  } else if (fromProv && toProv && fromProv === toProv) {
    score += 0.05;
  }

  return Math.min(1, Math.round(score * 1000) / 1000);
}

export function detectDuplicateCodes(items: GraphVerifyItem[]): DuplicateCodeHit[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const code = item.code.trim();
    if (!code) continue;
    counts.set(code, (counts.get(code) || 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([code, count]) => ({ code, count }));
}

/**
 * Recalcula coincidencia de aristas auto_regla contra datos de Fase 1.
 * Nunca marca verified_by_human: eso sigue exigiendo confirmación de un curador.
 */
export function verifyOntologyEdgesAgainstData(items: GraphVerifyItem[]): {
  checked: number;
  verified: number;
  weak: number;
  rejected: number;
  duplicates: DuplicateCodeHit[];
} {
  const itemsByCode = new Map(items.map((i) => [i.code, i]));
  let verified = 0;
  let weak = 0;
  let rejected = 0;
  let checked = 0;

  for (const edge of listOntologyEdges()) {
    if (edge.source !== 'auto_regla') continue;
    if (!itemsByCode.has(edge.from_code) || !itemsByCode.has(edge.to_code)) {
      continue;
    }
    const rate = computeEdgeMatchRate(edge, itemsByCode);
    const status = classifyMatchRate(rate);
    updateEdgeDataVerification(edge.id, status, rate);
    checked += 1;
    if (status === 'verified') verified += 1;
    else if (status === 'weak') weak += 1;
    else rejected += 1;
  }

  return {
    checked,
    verified,
    weak,
    rejected,
    duplicates: detectDuplicateCodes(items),
  };
}
