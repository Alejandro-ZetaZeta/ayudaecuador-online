/**
 * Troncales con número (E15, E20…) de `public/geo/rutas/`, una por provincia (docs/RUTAS.md).
 * Geometría © colaboradores de OpenStreetMap (ODbL). Dice qué carretera es, no dónde está el daño.
 */
import type { LatLng } from '../data/roadStretches';
import { PROVINCES } from './boundaries';

/** La troncal que nombra la fuente de una vía, en la provincia de esa vía. */
export interface Route { ref: string; province: string }

export interface RouteFeature {
  properties: { ref: string };
  geometry: { type: 'MultiLineString'; coordinates: [lng: number, lat: number][][] };
}

/** Trazado de una troncal en [lat, lng], listo para Leaflet. `null` si la provincia no la tiene. */
export function readRoute(features: RouteFeature[], ref: string): LatLng[][] | null {
  const found = features.find((f) => f.properties.ref === ref);
  return found ? found.geometry.coordinates.map((line) => line.map(([lng, lat]) => [lat, lng] as LatLng)) : null;
}

const loaded = new Map<string, Promise<RouteFeature[]>>();
function loadProvince(province: string): Promise<RouteFeature[]> {
  let job = loaded.get(province);
  if (!job) {
    job = fetch(`/geo/rutas/${PROVINCES[province].code}.geojson`).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()).features as RouteFeature[];
    });
    loaded.set(province, job);
    // Sin señal se vuelve a intentar la próxima vez que se elija la vía
    job.catch(() => loaded.delete(province));
  }
  return job;
}

/** Baja solo el archivo de la provincia de la vía, la primera vez que alguien la elige. */
export async function loadRoute({ ref, province }: Route): Promise<LatLng[][] | null> {
  if (!Object.hasOwn(PROVINCES, province)) return null;
  return readRoute(await loadProvince(province), ref);
}
