import type { EmergencyTypeId } from '../src/types/sitedeck.ts';
import { isValidEmergencyType } from './editorialStore.ts';
import { loadPersisted, savePersisted } from './persistence.ts';

export interface RegisteredRssSource {
  id: string;
  name: string;
  url: string;
  source_group?: 'publico' | 'privado' | 'verificacion';
  emergency_type: EmergencyTypeId;
  province: string;
  builtin: boolean;
  added_at: string;
  last_status: 'live_rss' | 'unavailable' | 'pending';
  last_items_count: number;
  last_checked_at: string | null;
}

export const rssSourcesStore: RegisteredRssSource[] = [
  // Fuentes públicas / oficiales verificadas (HTTP 200 XML real)
  { id: 'rss_sngr_official', name: 'SNGR / Gestión de Riesgos', url: 'https://www.gestionderiesgos.gob.ec/feed/', source_group: 'publico', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-01-01T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_ecu911_official', name: 'ECU 911', url: 'https://www.ecu911.gob.ec/feed/', source_group: 'publico', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_mtdh_official', name: 'Ministerio de Desarrollo Humano (MTDH)', url: 'https://www.desarrollohumano.gob.ec/feed/', source_group: 'publico', emergency_type: 'inundaciones', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_msp_official', name: 'Ministerio de Salud Pública', url: 'https://www.salud.gob.ec/feed/', source_group: 'publico', emergency_type: 'sanitaria', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_inamhi_official', name: 'INAMHI Meteorología e Hidrología', url: 'https://www.inamhi.gob.ec/feed/', source_group: 'publico', emergency_type: 'inundaciones', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_defensa_official', name: 'Ministerio de Defensa', url: 'https://www.defensa.gob.ec/feed/', source_group: 'publico', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_presidencia_official', name: 'Presidencia del Ecuador', url: 'https://www.presidencia.gob.ec/feed/', source_group: 'publico', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  // Medios privados, independientes y verificación periodística (HTTP 200 XML real)
  { id: 'rss_eluniverso', name: 'El Universo', url: 'https://www.eluniverso.com/arc/outboundfeeds/rss/?outputType=xml', source_group: 'privado', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_primicias', name: 'Primicias', url: 'https://www.primicias.ec/rss/home.xml', source_group: 'privado', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_elcomercio', name: 'El Comercio', url: 'https://www.elcomercio.com/feed/', source_group: 'privado', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_planv', name: 'Plan V', url: 'https://planv.com.ec/feed/', source_group: 'privado', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_gk', name: 'GK Ecuador', url: 'https://gk.city/feed/', source_group: 'privado', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
  { id: 'rss_ecuadorchequea', name: 'Ecuador Chequea (Verificación)', url: 'https://ecuadorchequea.com/feed/', source_group: 'verificacion', emergency_type: 'otra', province: 'Ecuador', builtin: true, added_at: '2026-12-22T00:00:00.000Z', last_status: 'pending', last_items_count: 0, last_checked_at: null },
];

const SNAPSHOT = 'rss_sources';

type SavedRssSource = Pick<RegisteredRssSource, 'id' | 'name' | 'url' | 'emergency_type' | 'province' | 'added_at'>;

/** Solo se guardan las que agregó el equipo: las oficiales salen del código y el último estado se vuelve a consultar. */
function saveRssSources(): boolean {
  return savePersisted<SavedRssSource[]>(
    SNAPSHOT,
    rssSourcesStore
      .filter((s) => !s.builtin)
      .map(({ id, name, url, emergency_type, province, added_at }) => ({ id, name, url, emergency_type, province, added_at }))
  );
}

function isSavedSource(v: unknown): v is SavedRssSource {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    [s.id, s.name, s.url, s.province, s.added_at].every((field) => typeof field === 'string' && field !== '') &&
    isValidEmergencyType(s.emergency_type)
  );
}

/** Se llama una vez al arrancar. La dirección se valida de nuevo por si alguien editó el archivo. */
export function loadRssSources(isSafeUrl: (url: string) => boolean): void {
  const saved = loadPersisted<unknown>(SNAPSHOT);
  if (saved === null) return;
  const rows: unknown[] = Array.isArray(saved) ? saved : [];
  let discarded = 0;
  for (const row of rows) {
    if (!isSavedSource(row) || !isSafeUrl(row.url)) {
      discarded += 1;
      continue;
    }
    // Si una fuente agregada pasó a ser oficial, vale la del código.
    if (rssSourcesStore.some((s) => s.id === row.id || s.url.toLowerCase() === row.url.toLowerCase())) continue;
    const { id, name, url, emergency_type, province, added_at } = row;
    rssSourcesStore.push({
      id, name, url, emergency_type, province, added_at,
      builtin: false, last_status: 'pending', last_items_count: 0, last_checked_at: null,
    });
  }
  if (discarded > 0) console.error(`[persistencia] Fuentes RSS: ${discarded} registro(s) no válidos se ignoraron.`);
}

export function addRssSource(source: RegisteredRssSource): boolean {
  rssSourcesStore.push(source);
  if (saveRssSources()) return true;
  rssSourcesStore.splice(rssSourcesStore.indexOf(source), 1);
  return false;
}

export function removeRssSource(index: number): RegisteredRssSource | 'not_saved' {
  const [removed] = rssSourcesStore.splice(index, 1);
  if (saveRssSources()) return removed;
  rssSourcesStore.splice(index, 0, removed);
  return 'not_saved';
}
