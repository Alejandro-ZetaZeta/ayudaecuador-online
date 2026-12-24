/**
 * Lo que una familia puede ir a recibir a un centro. Va aparte de `accepted_types`, que es lo que el centro
 * acepta como donación: recibir agua de quien dona no significa que ahí la entreguen.
 */
export type HelpType = 'agua' | 'comida' | 'salud' | 'techo';

/** `label` en un botón; `words` dentro de una frase. El orden es el de la pantalla. */
export const HELP_TYPES: { id: HelpType; label: string; words: string }[] = [
  { id: 'agua', label: 'Agua', words: 'agua' },
  { id: 'comida', label: 'Comida', words: 'comida' },
  { id: 'salud', label: 'Salud', words: 'atención de salud' },
  { id: 'techo', label: 'Dónde dormir', words: 'un lugar donde dormir' },
];

export interface CenterHelp {
  types: HelpType[];
  hours: string;
  /** Qué dan y qué hay que llevar. Puede ir vacío. */
  notes: string;
  confirmed_at: string;
}

/** Lo que ve quien busca ayuda. Nunca dice quién lo publicó. */
export interface HelpPlace extends CenterHelp {
  slug: string;
  name: string;
  province: string;
  canton: string;
  address_line: string;
  latitude: number;
  longitude: number;
  location_precision?: 'verificada' | 'aproximada';
  expires_at: string;
}

/**
 * Horas que vale lo que se publica sin que nadie lo confirme. Un dato viejo puede hacer que una familia
 * salga para nada, y con 36 horas basta confirmar una vez al día, a cualquier hora.
 */
export const HELP_HOURS = 36;

export const helpExpiresAt = (confirmedAt: string): string => new Date(Date.parse(confirmedAt) + HELP_HOURS * 3_600_000).toISOString();

export const isHelpCurrent = (confirmedAt: string, now = Date.now()): boolean => now < Date.parse(confirmedAt) + HELP_HOURS * 3_600_000;

const list = new Intl.ListFormat('es', { type: 'conjunction' });
/** «Agua y comida». */
export function helpWords(types: HelpType[]): string {
  const text = list.format(HELP_TYPES.filter((t) => types.includes(t.id)).map((t) => t.words));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
