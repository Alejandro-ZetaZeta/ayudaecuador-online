import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';

/**
 * Alertas del INAMHI, leídas de su canal público en formato CAP 1.2 (dominio público).
 * Cada alerta trae su zona y su hora de vencimiento: aparece y se quita sola, sin que nadie la escriba.
 */
const BASE = 'https://cap-sources.s3.amazonaws.com/ec-inamhi-es/';
export const INAMHI_FEED = `${BASE}rss.xml`;
/** Solo se piden archivos de esa carpeta: un enlace a otro lugar dentro del canal se ignora. */
const CAP_URL = /^https:\/\/cap-sources\.s3\.amazonaws\.com\/ec-inamhi-es\/[0-9-]+\.xml$/;
const REFRESH_MS = 10 * 60_000;
/** Si algo falló se vuelve a intentar antes, sin insistir en cada visita. */
const RETRY_MS = 5 * 60_000;
const TIMEOUT_MS = 6_000;
const MAX_BYTES = 512 * 1024;
const MAX_ALERTS = 40;
const PARALLEL = 5;

/** De menor a mayor. */
export const SEVERITIES = ['Minor', 'Moderate', 'Severe', 'Extreme'] as const;
export type Severity = (typeof SEVERITIES)[number];
type LatLng = [lat: number, lng: number];

export interface CapAlert {
  id: string; url: string; type: 'Alert' | 'Update' | 'Cancel'; references: string[]; sent: string;
  severity: Severity; starts: string; expires: string;
  headline: string; description: string; instruction: string;
  areas: { name: string; polygons: LatLng[][] }[];
}

export interface InamhiNotice {
  id: string; title: string; severity: Severity;
  sent_at: string; starts_at: string; expires_at: string;
  description: string; instruction: string; url: string;
  /** Provincias con al menos un cantón dentro de la zona. */
  provinces: string[];
  zones: { name: string; severity: Severity; polygons: LatLng[][] }[];
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const decode = (raw: string) => raw
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(lt|gt|quot|apos|amp));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : code === 10 ? '\n' : all;
  });
const blocks = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<(?:cap:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:cap:)?${tag}>`, 'g'))].map((m) => m[1]);
/** El correo del remitente no se publica, aunque venga dentro del texto. */
const text = (xml: string, tag: string, max = 200) =>
  decode(blocks(xml, tag)[0] ?? '').replace(/[^\s@]+@[^\s@]+\.[a-z]+/gi, '').trim().slice(0, max);
const date = (raw: string) => {
  const time = /^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(raw) ? Date.parse(raw) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/** Un polígono CAP es una lista «lat,lon lat,lon». Con un punto ilegible o fuera del país no se dibuja nada. */
function polygon(raw: string): LatLng[] | null {
  const points = raw.trim().split(/\s+/).map((pair) => pair.split(',').map(Number) as LatLng);
  const valid = points.length >= 4 && points.every((p) =>
    p.length === 2 && p[0] >= -6 && p[0] <= 3 && p[1] >= -93 && p[1] <= -74);
  return valid ? points : null;
}

/** Lee una alerta. `null` si es un ejercicio o una prueba, o si le falta algo sin lo que no se puede mostrar. */
export function parseCap(xml: string, url: string): CapAlert | null {
  if (text(xml, 'status') !== 'Actual' || text(xml, 'scope') !== 'Public') return null;
  const id = text(xml, 'identifier');
  const type = text(xml, 'msgType') as CapAlert['type'];
  const sent = date(text(xml, 'sent'));
  if (!id || !sent || !['Alert', 'Update', 'Cancel'].includes(type)) return null;
  // Cada referencia es «remitente,identificador,fecha»
  const references = decode(blocks(xml, 'references')[0] ?? '').trim().split(/\s+/).map((r) => r.split(',').at(-2) ?? '').filter(Boolean);
  const info = blocks(xml, 'info')[0] ?? '';
  const severity = text(info, 'severity') as Severity;
  const expires = date(text(info, 'expires'));
  const base = {
    id, url, type, references, sent, severity,
    starts: date(text(info, 'onset')) ?? date(text(info, 'effective')) ?? sent,
    expires: expires ?? sent,
    headline: text(info, 'headline') || text(info, 'event'),
    description: text(info, 'description', 3000),
    instruction: text(info, 'instruction', 3000),
    areas: blocks(info, 'area').flatMap((area) => {
      const polygons = blocks(area, 'polygon').map(polygon).filter((p): p is LatLng[] => p !== null);
      return polygons.length ? [{ name: text(area, 'areaDesc'), polygons }] : [];
    }),
  };
  // Una cancelación solo necesita decir qué cancela
  if (type === 'Cancel') return base;
  return expires && SEVERITIES.includes(severity) && base.headline && base.areas.length ? base : null;
}

function inside([lat, lng]: LatLng, ring: LatLng[]): boolean {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [aLat, aLng] = ring[i];
    const [bLat, bLng] = ring[j];
    if ((aLat > lat) !== (bLat > lat) && lng < ((bLng - aLng) * (lat - aLat)) / (bLat - aLat) + aLng) within = !within;
  }
  return within;
}

export interface CantonPoint { province: string; at: LatLng }
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export interface Canton extends CantonPoint { name: string }

/** El mapa trae los nombres en mayúsculas: «SAN MIGUEL DE LOS BANCOS» pasa a «San Miguel de los Bancos». */
const cantonName = (raw: string) => raw.trim().replace(/\s+/g, ' ').toLowerCase()
  .replace(/(^|[ (-])(\p{L})/gu, (_all, before: string, letter: string) => before + letter.toUpperCase())
  .replace(/ (?:De|Del|La|Las|Los|El|Y)(?= )/g, (word) => word.toLowerCase())
  .replace(/^Distrito Metropolitano de /, '');

/** Un punto por cantón, el centro de su contorno: dice a qué provincias llega una zona y dónde se pide el pronóstico. */
export function readCantons(file: string): Canton[] {
  const { features } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return features.flatMap(({ properties, geometry }: any) => {
    const province = ECUADOR_PROVINCES.find((p) => plain(p) === plain(properties.provincia ?? ''));
    if (!province) return [];
    const outer: number[][][] = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((p: number[][][]) => p[0]);
    const ring = outer.reduce((a, b) => (b.length > a.length ? b : a));
    const mean = (axis: 0 | 1) => ring.reduce((sum, p) => sum + p[axis], 0) / ring.length;
    return [{ province, name: cantonName(properties.canton), at: [mean(1), mean(0)] as LatLng }];
  });
}

const rank = (s: Severity) => SEVERITIES.indexOf(s);
const sentence = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/**
 * El INAMHI publica un mismo aviso como varias alertas, una por zona y severidad. Se juntan las que comparten
 * texto y vencimiento; si una misma zona viene con dos severidades, queda la mayor.
 */
export function currentNotices(alerts: CapAlert[], cantons: CantonPoint[], now: number): InamhiNotice[] {
  const replaced = new Set(alerts.filter((a) => a.type !== 'Alert').flatMap((a) => a.references));
  const groups = new Map<string, CapAlert[]>();
  for (const a of alerts) {
    if (a.type === 'Cancel' || replaced.has(a.id) || Date.parse(a.expires) <= now) continue;
    const key = JSON.stringify([a.headline, a.description, a.instruction, a.expires]);
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.entries()].map(([key, group]) => {
    const zones = new Map<string, InamhiNotice['zones'][number]>();
    for (const a of group) {
      for (const { name, polygons } of a.areas) {
        const shape = JSON.stringify(polygons);
        const known = zones.get(shape);
        if (!known || rank(a.severity) > rank(known.severity)) zones.set(shape, { name, severity: a.severity, polygons });
      }
    }
    const rings = [...zones.values()].flatMap((z) => z.polygons);
    const dates = (pick: (a: CapAlert) => string) => group.map(pick).sort();
    const latest = group.reduce((a, b) => (b.sent > a.sent ? b : a));
    return {
      id: `inamhi-${createHash('sha256').update(key).digest('hex').slice(0, 12)}`,
      title: sentence(latest.headline),
      severity: group.map((a) => a.severity).reduce((a, b) => (rank(b) > rank(a) ? b : a)),
      sent_at: latest.sent,
      starts_at: dates((a) => a.starts)[0],
      expires_at: latest.expires,
      description: latest.description,
      instruction: latest.instruction,
      url: latest.url,
      provinces: ECUADOR_PROVINCES.filter((p) => cantons.some((c) => c.province === p && rings.some((r) => inside(c.at, r)))),
      // La más grave al final: se dibuja encima
      zones: [...zones.values()].sort((a, b) => rank(a.severity) - rank(b.severity)),
    };
  }).sort((a, b) => rank(b.severity) - rank(a.severity) || b.sent_at.localeCompare(a.sent_at));
}

interface Options { fetch?: typeof fetch; now?: () => number; cantons?: () => CantonPoint[] }

/** Lee el canal como mucho cada 10 minutos, y solo si alguien lo pide. Si falla, sigue sirviendo lo último que leyó. */
export function createInamhiSource({ fetch: get = (...args) => fetch(...args), now = Date.now, cantons = () => [] }: Options = {}) {
  const alerts = new Map<string, CapAlert | null>();
  let checkedAt: number | null = null;
  let nextAt = 0;
  let running: Promise<void> | null = null;
  let places: CantonPoint[] | null = null;

  async function read(url: string): Promise<string> {
    const res = await get(url, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9', 'User-Agent': 'AyudaEcuadorRSS/1.0 (+https://ayudaecuador.online)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) throw new Error('Respuesta demasiado grande');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  async function refresh() {
    try {
      const feed = await read(INAMHI_FEED);
      if (!/<rss\b/.test(feed)) throw new Error('No es un canal RSS');
      const links = blocks(feed, 'item').map((item) => text(item, 'link', 300)).filter((url) => CAP_URL.test(url));
      // Un archivo publicado no cambia: solo se piden los nuevos
      const missing = [...new Set(links)].slice(0, MAX_ALERTS).filter((url) => !alerts.has(url));
      let failed = 0;
      const worker = async () => {
        for (let url = missing.shift(); url; url = missing.shift()) {
          try { alerts.set(url, parseCap(await read(url), url)); } catch { failed++; }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      // Lo cancelado o reemplazado no vuelve, aunque el aviso que lo cancela ya no esté en el canal
      const replaced = new Set([...alerts.values()].flatMap((a) => (a && a.type !== 'Alert' ? a.references : [])));
      for (const [url, a] of alerts) if (a && replaced.has(a.id)) alerts.set(url, null);
      // Lo vencido se olvida cuando también salió del canal
      for (const [url, a] of alerts) if (!links.includes(url) && (!a || Date.parse(a.expires) <= now())) alerts.delete(url);
      if (failed) throw new Error(`${failed} alertas sin leer`);
      checkedAt = now();
      nextAt = now() + REFRESH_MS;
    } catch (error) {
      nextAt = now() + RETRY_MS;
      console.warn(`[inamhi] No se pudo leer el canal: ${(error as Error).message}`);
    }
  }

  return async function load() {
    if (now() >= nextAt && !running) running = refresh().finally(() => { running = null; });
    // La primera visita espera; las demás reciben lo que ya hay mientras se actualiza
    if (running && !alerts.size) await running;
    if (!places) {
      try { places = cantons(); } catch { places = []; }
    }
    return {
      source: 'INAMHI',
      source_url: INAMHI_FEED,
      checked_at: checkedAt && new Date(checkedAt).toISOString(),
      notices: currentNotices([...alerts.values()].filter((a): a is CapAlert => a !== null), places, now()),
    };
  };
}
