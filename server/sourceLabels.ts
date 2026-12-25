import { EL_NINO_2026_RECORDS } from './elNino2026Seed.ts';

/** Hasta el 25 de diciembre los datos base decían «Polimétrica» como fuente. Ahora dicen quién publicó cada enlace. */
const ANTES = 'Polimétrica';
const PUBLICO = new Map(
  EL_NINO_2026_RECORDS.flatMap((r) => [r, ...(r.earlier ?? [])]).map((s) => [s.source_uri, s.source_name] as const)
);

/**
 * `refreshUntouched` no trae este cambio a lo ya guardado, porque la fecha del dato base es la misma, y tampoco
 * a lo que editó el equipo. Aquí solo cambia el nombre de la fuente: lo demás queda como está guardado.
 */
export function relabelSources<T extends { sources: { url: string | null; label: string }[] }>(item: T): T {
  if (!item.sources?.some((s) => s.label === ANTES)) return item;
  return { ...item, sources: item.sources.map((s) => (s.label === ANTES ? { ...s, label: PUBLICO.get(s.url ?? '') ?? s.label } : s)) };
}

/** Lo mismo para las notas del historial de una vía, que llevan la fuente dentro del texto. */
export function relabelHistory<T extends { source_uri?: string | null; history: { actor_role: string; note: string }[] }>(item: T): T {
  if (!item.history?.some((h) => h.actor_role === 'curated_seed' && h.note.includes(ANTES))) return item;
  const actual = PUBLICO.get(item.source_uri ?? '');
  return {
    ...item,
    history: item.history.map((h) => {
      if (h.actor_role !== 'curated_seed') return h;
      const note = h.note
        .replace(`Importado desde ${ANTES} (`, `Importado desde ${actual ?? ANTES} (`)
        .replace(new RegExp(`Fuente: ${ANTES}, (\\S+)$`), (todo, url) => (PUBLICO.has(url) ? `Fuente: ${PUBLICO.get(url)}, ${url}` : todo));
      return note === h.note ? h : { ...h, note };
    }),
  };
}
