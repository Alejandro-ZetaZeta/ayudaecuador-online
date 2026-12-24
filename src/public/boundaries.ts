import type { Point, Zone } from './data';

/**
 * Límites oficiales de cantones y parroquias (docs/LIMITES_TERRITORIALES.md).
 * Se descarga solo la provincia elegida: entre 6 y 47 KB. Si falla, el mapa sigue igual, sin las líneas.
 */
export const PROVINCES: Record<string, { code: string; /** Oeste, sur, este, norte. */ box: [number, number, number, number] }> = {
  'Azuay': { code: '01', box: [-79.7638, -3.6265, -78.4221, -2.5169] },
  'Bolívar': { code: '02', box: [-79.3926, -2.2027, -78.8513, -1.15] },
  'Cañar': { code: '03', box: [-79.5243, -2.8412, -78.4627, -2.2122] },
  'Carchi': { code: '04', box: [-78.5489, 0.3443, -77.5316, 1.1977] },
  'Cotopaxi': { code: '05', box: [-79.3379, -1.2192, -78.3636, -0.3315] },
  'Chimborazo': { code: '06', box: [-79.2546, -2.6269, -78.3574, -1.4304] },
  'El Oro': { code: '07', box: [-80.3137, -3.889, -79.3661, -3.0485] },
  'Esmeraldas': { code: '08', box: [-80.1022, -0.0397, -78.4264, 1.4696] },
  'Guayas': { code: '09', box: [-80.5636, -3.0643, -79.1064, -0.8444] },
  'Imbabura': { code: '10', box: [-79.2748, 0.1221, -77.811, 0.876] },
  'Loja': { code: '11', box: [-80.4863, -4.7473, -79.0951, -3.3294] },
  'Los Ríos': { code: '12', box: [-79.8761, -2.1325, -79.0835, -0.5386] },
  'Manabí': { code: '13', box: [-80.9125, -1.9473, -79.405, 0.3818] },
  'Morona Santiago': { code: '14', box: [-78.9526, -3.5875, -76.6921, -1.4484] },
  'Napo': { code: '15', box: [-78.4299, -1.2486, -77.0244, 0.0337] },
  'Pastaza': { code: '16', box: [-78.1779, -2.61, -75.5854, -1.0039] },
  'Pichincha': { code: '17', box: [-79.3715, -0.6767, -77.8398, 0.3267] },
  'Tungurahua': { code: '18', box: [-78.9379, -1.5231, -78.1101, -0.9945] },
  'Zamora Chinchipe': { code: '19', box: [-79.4277, -5.0152, -78.3652, -3.3422] },
  'Galápagos': { code: '20', box: [-92.0062, -1.4115, -89.2411, 1.6816] },
  'Sucumbíos': { code: '21', box: [-77.9772, -0.6558, -75.2234, 0.6618] },
  'Orellana': { code: '22', box: [-77.6286, -1.5642, -75.1871, -0.0454] },
  'Santo Domingo de los Tsáchilas': { code: '23', box: [-79.6156, -0.7001, -78.7461, 0.0259] },
  'Santa Elena': { code: '24', box: [-81.0077, -2.5068, -80.2003, -1.6686] },
};

type Pair = [lng: number, lat: number];
type Geometry = { type: 'Polygon'; coordinates: Pair[][] } | { type: 'MultiPolygon'; coordinates: Pair[][][] };
export interface Parish {
  properties: { dpa_parroquia: string; parroquia: string; tipo: string; dpa_canton: string | null; canton: string | null };
  geometry: Geometry;
}
type Line = [lat: number, lng: number][];

export interface Boundaries { parishes: Parish[]; lines: Record<'province' | 'canton' | 'parish', Line[]> }

const polygons = (g: Geometry): Pair[][][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/**
 * Separa los bordes por lo que dividen. Las parroquias vecinas comparten los mismos vértices, así que un tramo
 * que aparece una vez es el borde de la provincia, y uno que aparece dos veces divide cantones o parroquias.
 */
export function readBoundaries(features: Parish[]): Boundaries {
  // Una zona en estudio que no es de ningún cantón no se dibuja: todavía no se sabe de quién es.
  const parishes = features.filter((f) => f.properties.dpa_canton);
  const sides = new Map<string, Set<string>>();
  const count = new Map<string, number>();
  const id = (a: Pair, b: Pair) => {
    const [p, q] = [a.join(), b.join()];
    return p < q ? `${p} ${q}` : `${q} ${p}`;
  };
  const rings = parishes.flatMap((f) => polygons(f.geometry).flat().map((ring) => ({ ring, canton: f.properties.dpa_canton! })));
  for (const { ring, canton } of rings) {
    for (let i = 1; i < ring.length; i++) {
      const key = id(ring[i - 1], ring[i]);
      sides.set(key, (sides.get(key) ?? new Set()).add(canton));
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  const lines: Boundaries['lines'] = { province: [], canton: [], parish: [] };
  const drawn = new Set<string>();
  for (const { ring } of rings) {
    let kind: keyof typeof lines | null = null;
    for (let i = 1; i < ring.length; i++) {
      const key = id(ring[i - 1], ring[i]);
      const [[x0, y0], [x1, y1]] = [ring[i - 1], ring[i]];
      if (drawn.has(key)) {
        kind = null;
        continue;
      }
      drawn.add(key);
      const next = count.get(key) === 1 ? 'province' : sides.get(key)!.size > 1 ? 'canton' : 'parish';
      if (next === kind) lines[next].at(-1)!.push([y1, x1]);
      else lines[next].push([[y0, x0], [y1, x1]]);
      kind = next;
    }
  }
  return { parishes, lines };
}

const inside = (g: Geometry, { lat, lng }: Point) =>
  polygons(g).some((rings) => {
    let odd = false;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        if (ay > lat !== by > lat && lng < ((bx - ax) * (lat - ay)) / (by - ay) + ax) odd = !odd;
      }
    }
    return odd;
  });

const SMALL = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e']);
/** La fuente escribe todo en mayúsculas: «SAN JOSÉ DE ANCÓN» pasa a «San José de Ancón». */
export const properName = (text: string): string =>
  text.toLocaleLowerCase('es').replace(/\p{L}+/gu, (word, at: number) => (at && SMALL.has(word) ? word : word[0].toLocaleUpperCase('es') + word.slice(1)));

const describe = (p: Parish['properties']) => ({
  canton: `Cantón ${properName(p.canton!)}`,
  // La capa junta todas las parroquias urbanas de cada cabecera: no se puede decir cuál es.
  parish: p.tipo === 'cabecera_cantonal' ? 'Zona de la cabecera del cantón' : p.tipo === 'rural' ? `Parroquia ${properName(p.parroquia)}` : 'Límite entre parroquias en estudio',
});

/** Cantón y parroquia de un punto del mapa. `null` si cae fuera de la provincia dibujada. */
export function placeAt(parishes: Parish[], at: Point): { canton: string; parish: string } | null {
  const found = parishes.find((f) => inside(f.geometry, at));
  return found ? describe(found.properties) : null;
}

/** Metros por grado de latitud. */
const DEGREE = 111_320;
/** Metros de un punto al borde de una parroquia. */
function edgeDistance(g: Geometry, { lat, lng }: Point): number {
  const shrink = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const ring of polygons(g).flat()) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = [(ring[i - 1][0] - lng) * shrink, ring[i - 1][1] - lat];
      const [dx, dy] = [(ring[i][0] - lng) * shrink - ax, ring[i][1] - lat - ay];
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best * DEGREE;
}

const loaded = new Map<string, Promise<Boundaries>>();
export function loadBoundaries(province: string): Promise<Boundaries> {
  let job = loaded.get(province);
  if (!job) {
    job = fetch(`/geo/parroquias/${PROVINCES[province].code}.geojson`).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return readBoundaries((await res.json()).features);
    });
    loaded.set(province, job);
    // Sin señal se vuelve a intentar la próxima vez que se elija
    job.catch(() => loaded.delete(province));
  }
  return job;
}

/** La costa está simplificada a 200 m: el malecón de Manta queda unos metros «en el mar». */
const SHORE = 300;
export interface Located { province: string; canton: string; parish: string }

/**
 * Provincia, cantón y parroquia de un punto. Se calcula en el teléfono: solo se pide el archivo de las provincias
 * cercanas, nunca se envía el punto. `null` si está a más de 300 m de cualquier cantón; falla si faltó un archivo para saberlo.
 */
export async function locate(at: Point): Promise<Located | null> {
  const near = Object.keys(PROVINCES).filter((name) => {
    const [west, south, east, north] = PROVINCES[name].box;
    const margin = SHORE / DEGREE;
    return at.lng >= west - margin && at.lng <= east + margin && at.lat >= south - margin && at.lat <= north + margin;
  });
  const results = await Promise.allSettled(near.map(loadBoundaries));
  for (const [i, result] of results.entries()) {
    const place = result.status === 'fulfilled' && placeAt(result.value.parishes, at);
    if (place) return { province: near[i], ...place };
  }
  if (results.some((r) => r.status === 'rejected')) throw new Error('Faltan límites para ubicar el punto.');
  let shore: Located | null = null;
  let closest = SHORE;
  for (const [i, result] of results.entries()) {
    for (const parish of result.status === 'fulfilled' ? result.value.parishes : []) {
      const away = edgeDistance(parish.geometry, at);
      if (away < closest) {
        closest = away;
        shore = { province: near[i], ...describe(parish.properties) };
      }
    }
  }
  return shore;
}

/** Lo que se pinta de una alerta. `whole`: la fuente no nombra cantones y van las provincias enteras. */
export interface Painted { areas: { name: string; parishes: Parish[] }[]; whole: boolean }

const plain = (text: string) =>
  text.replace(/\([^)]*\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Busca en el texto de la alerta los cantones y parroquias que nombra, con su nombre completo y dentro de sus provincias.
 * Un nombre que no se reconoce, o que puede ser de dos lugares, no se pinta: no se adivina.
 */
export function readZone({ provinces, text }: Zone, loaded: { province: string; parishes: Parish[] }[]): Painted {
  const all = loaded.flatMap((l) => l.parishes);
  const names = text.replace(/\([^)]*\)/g, ' ').split(/[,;/]|\s[ye]\s/).map((part) => plain(part).replace(/^(canton|parroquia|provincia de|provincia) /, '')).filter(Boolean);
  const areas = new Map<string, Painted['areas'][number]>();
  for (const name of new Set(names)) {
    const province = loaded.find((l) => plain(l.province) === name);
    // «Esmeraldas» es provincia y cantón: en una alerta de varias provincias se lee como provincia
    if (province && provinces.length > 1) {
      areas.set(province.province, { name: province.province, parishes: province.parishes });
      continue;
    }
    const cantons = new Set(all.filter((p) => plain(p.properties.canton!) === name).map((p) => p.properties.dpa_canton!));
    if (cantons.size === 1) {
      const [code] = cantons;
      const parishes = all.filter((p) => p.properties.dpa_canton === code);
      areas.set(code, { name: describe(parishes[0].properties).canton, parishes });
      continue;
    }
    const rural = all.filter((p) => p.properties.tipo === 'rural' && plain(p.properties.parroquia) === name);
    if (!cantons.size && rural.length === 1) areas.set(rural[0].properties.dpa_parroquia, { name: describe(rural[0].properties).parish, parishes: rural });
  }
  if (areas.size) return { areas: [...areas.values()], whole: false };
  return { areas: loaded.map((l) => ({ name: l.province, parishes: l.parishes })), whole: true };
}

export async function loadZone(zone: Zone): Promise<Painted> {
  const known = zone.provinces.filter((p) => Object.hasOwn(PROVINCES, p));
  return readZone(zone, await Promise.all(known.map(async (province) => ({ province, parishes: (await loadBoundaries(province)).parishes }))));
}

export const polygonsOf = (parishes: Parish[]) => parishes.flatMap((p) => polygons(p.geometry));
