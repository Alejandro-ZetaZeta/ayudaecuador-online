import { open } from 'node:fs/promises';
import { BALANCE_UNITS, type DonationBalance, type NeedCategory, type PreviewCenter } from '../src/types/sitedeck.ts';

export type DonationBalances = ReadonlyMap<string, DonationBalance>;

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// El archivo es un corte completo del turno. Nunca se agregan los números de dos filas.
export function parseBalances(
  data: unknown, centers: readonly PreviewCenter[], category: NeedCategory, now = Date.now(),
): DonationBalances {
  if (!Array.isArray(data)) throw new Error('Se esperaba una lista de saldos.');
  const balances = new Map<string, DonationBalance>();
  const seen = new Set<string>();
  for (const row of data) {
    const center = centers.find(c => c.slug === row?.center_slug);
    if (!center || !center.accepted_types.includes(row.category)) {
      throw new Error('Centro o categoría no admitidos.');
    }
    const key = center.slug + '/' + row.category;
    if (seen.has(key)) throw new Error('Centro y categoría repetidos.');
    seen.add(key);
    const { unit, requested, received, committed, reported_by, urgency, confirmed_at, ttl_hours } = row;
    if (!count(requested) || !count(received) || !count(committed) ||
        typeof unit !== 'string' || !Object.hasOwn(BALANCE_UNITS, unit) ||
        !['bodega', 'coordinacion'].includes(reported_by) ||
        !['critica', 'alta', 'media'].includes(urgency)) {
      throw new Error('Saldo incompleto o unidad no admitida.');
    }
    const start = Date.parse(confirmed_at);
    const calendarDay = new Date(String(confirmed_at).slice(0, 10) + 'T00:00:00Z');
    if (typeof confirmed_at !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(confirmed_at) ||
        !Number.isFinite(start) || start > now ||
        !Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== confirmed_at.slice(0, 10) ||
        !count(ttl_hours) || ttl_hours < 1 || ttl_hours > (center.ttl_hours ?? 48)) {
      throw new Error('Fecha o plazo de confirmación inválidos.');
    }
    const end = start + ttl_hours * 3_600_000;
    if (now >= end || row.category !== category) continue;
    const to_receive = Math.max(0, requested - received);
    // Proyectar únicamente valores validados. Nunca devolver las notas privadas del archivo.
    balances.set(center.slug, {
      unit: unit as DonationBalance['unit'], requested, received, committed, to_receive,
      unassigned: Math.max(0, to_receive - committed),
      urgency, reported_by, confirmed_at, expires_at: new Date(end).toISOString(),
    });
  }
  return balances;
}

/** Una ruta sin configurar conserva el comportamiento del directorio sin cantidades. */
export async function readDonationBalances(
  centers: readonly PreviewCenter[], category: NeedCategory | '',
): Promise<DonationBalances | null> {
  const file = process.env.DONATION_BALANCES_FILE?.trim();
  if (!file || !category) return new Map();
  try {
    const handle = await open(file, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 512 * 1024) return null;
      const rows = JSON.parse(await handle.readFile('utf8'));
      return parseBalances(rows, centers, category);
    } finally {
      await handle.close();
    }
  } catch {
    // Un corte configurado pero ilegible es distinto de una bodega sin datos.
    return null;
  }
}
