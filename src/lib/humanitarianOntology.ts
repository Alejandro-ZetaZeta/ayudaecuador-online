/**
 * Lightweight humanitarian ontology for Ecuador.
 * Shared by the in-process server index and the browser synonym fallback.
 */

export interface OntologyGroup {
  concept: string;
  synonyms: string[];
}

export const ONTOLOGY_GROUPS: OntologyGroup[] = [
  { concept: 'agua', synonyms: ['agua', 'botellon', 'sed', 'beber', 'potable', 'hidratacion', 'suero', 'galon', 'cisterna'] },
  { concept: 'alimentos', synonyms: ['comida', 'alimentos', 'viveres', 'enlatados', 'arroz', 'atun', 'leche', 'canasta', 'cocina', 'raciones', 'hambre'] },
  { concept: 'medicina', synonyms: ['medicina', 'remedios', 'insulina', 'fiebre', 'salud', 'doctor', 'hospital', 'primeros', 'auxilios', 'botiquin', 'vacuna', 'curitas'] },
  { concept: 'albergue', synonyms: ['albergue', 'refugio', 'dormir', 'carpa', 'colchon', 'colchoneta', 'cobija', 'frazada', 'techo', 'desalojados'] },
  { concept: 'logistica', synonyms: ['transporte', 'camioneta', '4x4', 'camion', 'flete', 'llevar', 'traslado', 'bodega', 'lancha', 'diesel', 'gasolina'] },
  { concept: 'ropa', synonyms: ['ropa', 'abrigo', 'poncho', 'impermeable', 'saco', 'camisa', 'pantalon'] },
  { concept: 'calzado', synonyms: ['calzado', 'botas', 'zapatos', 'zapato', 'bota', 'botas de caucho', 'botas de lluvia'] },
  { concept: 'panales', synonyms: ['panales', 'panal', 'pañales', 'pañal'] },
  { concept: 'saneamiento', synonyms: ['aseo', 'higiene', 'jabon', 'cloro', 'toallas', 'repelente', 'desinfectante', 'bano', 'limpieza'] },
  { concept: 'rescate', synonyms: ['rescate', 'atrapado', 'inundacion', 'derrumbe', 'puente', 'via', 'cerrada', 'bomberos', 'emergencia', 'evacuacion'] },
  { concept: 'energia', synonyms: ['luz', 'energia', 'generador', 'linterna', 'pilas', 'bateria', 'cargador', 'solar', 'planta'] },
  { concept: 'conectividad', synonyms: ['internet', 'wifi', 'radio', 'senal', 'antena', 'comunicacion', 'starlink', 'telefono'] },
  { concept: 'veterinaria', synonyms: ['perro', 'gato', 'mascota', 'mascotas', 'animal', 'veterinario', 'croquetas'] },
  { concept: 'voluntarios', synonyms: ['voluntario', 'ayudar', 'tiempo', 'manos', 'turno', 'brigada', 'apoyo', 'computador', 'celular', 'remoto'] },
];

const STOPWORDS = new Set([
  'de', 'la', 'el', 'en', 'y', 'a', 'los', 'las', 'un', 'una', 'por', 'para', 'con',
  'que', 'cual', 'cuales', 'donde', 'hay', 'se', 'es', 'son', 'mas', 'del', 'al', 'o',
]);

export function normalizeOntologyText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function synonymContentTokens(syn: string): string[] {
  return normalizeOntologyText(syn)
    .split(' ')
    .filter((part) => part.length >= 2 && !STOPWORDS.has(part));
}

function tokenMatchesSynonym(token: string, synonym: string): boolean {
  if (token === synonym) return true;
  // Conservative Spanish plurals: agua/aguas, medicina/medicinas, albergue/albergues.
  // Do not treat short stems as prefixes, so "pan" never expands "panales".
  if (synonym.length >= 4 && (token === `${synonym}s` || token === `${synonym}es`)) return true;
  if (token.length >= 4 && (synonym === `${token}s` || synonym === `${token}es`)) return true;
  return false;
}

function groupMatchesQuery(group: OntologyGroup, tokens: string[], normalizedQuery: string): boolean {
  for (const syn of group.synonyms) {
    const normalizedSyn = normalizeOntologyText(syn);
    if (!normalizedSyn) continue;
    if (normalizedSyn.includes(' ')) {
      if (normalizedQuery.includes(normalizedSyn)) return true;
      continue;
    }
    if (tokens.some((token) => tokenMatchesSynonym(token, normalizedSyn))) return true;
  }
  return false;
}

export function expandQueryOntology(rawQuery: string): {
  tokens: string[];
  expandedTokens: string[];
  concepts: string[];
} {
  const normalizedQuery = normalizeOntologyText(rawQuery);
  const tokens = normalizedQuery
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  const expanded = new Set<string>(tokens);
  const concepts = new Set<string>();

  for (const group of ONTOLOGY_GROUPS) {
    if (!groupMatchesQuery(group, tokens, normalizedQuery)) continue;
    concepts.add(group.concept);
    for (const syn of group.synonyms) {
      const normalizedSyn = normalizeOntologyText(syn);
      if (!normalizedSyn) continue;
      expanded.add(normalizedSyn);
      for (const part of synonymContentTokens(syn)) {
        expanded.add(part);
      }
    }
  }

  return {
    tokens,
    expandedTokens: Array.from(expanded),
    concepts: Array.from(concepts),
  };
}

export function haystackHasTerm(haystack: string, term: string): boolean {
  const hay = normalizeOntologyText(haystack);
  const needle = normalizeOntologyText(term);
  if (!hay || !needle) return false;
  if (needle.includes(' ')) return ` ${hay} `.includes(` ${needle} `);
  return hay.split(' ').includes(needle);
}
