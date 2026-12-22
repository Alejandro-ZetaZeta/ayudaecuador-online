import { createHash } from 'node:crypto';

/**
 * Normalización determinista de nombres y términos (minúsculas, sin tildes, compacto).
 * Implementación propia para el portal; no copia código de repositorios externos.
 */

export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}+/gu, '');
}

export function normalizeTerm(value: string): string {
  return stripDiacritics(String(value || ''))
    .toLowerCase()
    .replace(/[_/.-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactTerm(value: string): string {
  return normalizeTerm(value).replace(/\s+/g, '');
}

export function termsEqual(query: string, candidate: string): boolean {
  const q = normalizeTerm(query);
  const c = normalizeTerm(candidate);
  if (!q || !c) return false;
  return q === c || compactTerm(q) === compactTerm(c);
}

export function termsMatch(query: string, candidate: string): boolean {
  const q = normalizeTerm(query);
  const c = normalizeTerm(candidate);
  if (!q || !c) return false;
  if (termsEqual(query, candidate)) return true;
  return c.includes(q) || q.includes(c);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
