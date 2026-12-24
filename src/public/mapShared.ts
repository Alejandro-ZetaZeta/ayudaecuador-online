import { ROAD_STRETCHES } from '../data/roadStretches';
import type { Point, Zone } from './data';

export interface MapPoint extends Point { id: string; title: string; kind: 'center' | 'closed' | 'trouble'; stretch?: string }

export interface PublicMapProps {
  points: MapPoint[];
  from: Point | null;
  fit?: number;
  /** Provincia elegida: se encuadra y se dibujan sus cantones y parroquias. */
  province?: string;
  /** Zona de la alerta elegida: se pinta y se encuadra. */
  zone?: Zone;
  selected?: string | null;
  onSelect: (id: string) => void;
  wheelZoom: boolean;
}

export const COUNTRY = { lat: -1.45, lng: -78.9 };
/** Nivel de calle: se leen los nombres y se ve la cuadra. */
export const STREET_ZOOM = 16;
export const LINE = { closed: '#c4161c', trouble: '#7a4b00', center: '#0a4a9e' };
const MERGE_PX = 40;

export const stretchOf = (p: MapPoint) => (p.stretch ? ROAD_STRETCHES[p.stretch] : undefined);

function toPixels(p: Point, zoom: number) {
  const size = 256 * 2 ** zoom;
  const sin = Math.sin((p.lat * Math.PI) / 180);
  return { x: ((p.lng + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

/** Junta los puntos que se taparían entre sí a este nivel de acercamiento. El elegido siempre va solo. */
export function group(points: MapPoint[], zoom: number, selected?: string | null): MapPoint[][] {
  const groups: { x: number; y: number; points: MapPoint[] }[] = [];
  const alone: MapPoint[][] = [];
  for (const p of points) {
    if (p.id === selected) {
      alone.push([p]);
      continue;
    }
    const at = toPixels(p, zoom);
    const near = groups.find((g) => Math.hypot(g.x - at.x, g.y - at.y) < MERGE_PX);
    if (near) near.points.push(p);
    else groups.push({ ...at, points: [p] });
  }
  return [...groups.map((g) => g.points), ...alone];
}

export const mean = (list: Point[]): Point => ({
  lat: list.reduce((sum, p) => sum + p.lat, 0) / list.length,
  lng: list.reduce((sum, p) => sum + p.lng, 0) / list.length,
});

/** Galápagos está a 1.000 km: solo se encuadra si es lo que se busca. */
export function toFrame(points: MapPoint[], fit?: number): MapPoint[] {
  const mainland = points.filter((p) => p.lng > -85);
  return (mainland.length ? mainland : points).slice(0, fit);
}
