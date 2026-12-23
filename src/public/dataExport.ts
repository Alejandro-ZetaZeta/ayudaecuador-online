import type { Item, LayerId } from './data';

export type Records = Record<LayerId, Item[]>;

export const KINDS: { id: LayerId; label: string; one: string; many: string }[] = [
  { id: 'alertas', label: 'Alertas', one: 'alerta', many: 'alertas' },
  { id: 'vias', label: 'Vías afectadas', one: 'vía', many: 'vías' },
  { id: 'albergues', label: 'Albergues', one: 'albergue', many: 'albergues' },
  { id: 'necesidades', label: 'Lo que se necesita', one: 'necesidad', many: 'necesidades' },
  { id: 'centros', label: 'Centros de donación', one: 'centro', many: 'centros' },
];

export const newestOf = (items: Item[]) => items.reduce((last, i) => (Date.parse(i.at) > (Date.parse(last) || 0) ? i.at : last), '');
export const isStale = (i: Item, now = Date.now()) => !i.at || now - Date.parse(i.at) > i.freshHours * 3_600_000;

/** Una fila por provincia con registros. Una alerta que cubre varias provincias cuenta en cada una. */
export function byProvince(records: Records): { province: string; counts: Partial<Record<LayerId, number>> }[] {
  const rows = new Map<string, Partial<Record<LayerId, number>>>();
  for (const { id } of KINDS) {
    for (const item of records[id]) {
      for (const province of new Set(item.provinces)) {
        const counts = rows.get(province) ?? {};
        counts[id] = (counts[id] ?? 0) + 1;
        rows.set(province, counts);
      }
    }
  }
  return [...rows].map(([province, counts]) => ({ province, counts })).sort((a, b) => a.province.localeCompare(b.province, 'es'));
}

/** Evita que una hoja de cálculo ejecute como fórmula un texto que vino de afuera. */
const cell = (value: unknown) => {
  const text = typeof value === 'number' ? String(value) : String(value ?? '').replace(/\s+/g, ' ').trim().replace(/^[=+\-@]/, "'$&");
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const COLUMNS = ['id', 'tipo', 'titulo', 'estado', 'provincias', 'lugar', 'detalle', 'latitud', 'longitud', 'nota_ubicacion', 'fecha_del_dato', 'puede_haber_cambiado', 'fuente'];

/** Lo mismo que muestra la página, en una hoja. La marca inicial hace que Excel lea bien las tildes. */
export function toCsv(records: Records, now = Date.now()): string {
  const rows = KINDS.flatMap(({ id, one }) => records[id].map((i) => [
    i.id, one, i.title, i.state?.label, i.provinces.join('; '),
    // En vías y alertas la segunda línea es la fecha, no un lugar.
    id === 'vias' || id === 'alertas' ? '' : i.sub,
    i.text, i.point?.lat, i.point?.lng, i.facts.find(([label]) => label === 'Ubicación')?.[1],
    i.at, isStale(i, now) ? 'sí' : 'no', i.source,
  ]));
  return `\ufeff${[COLUMNS, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
