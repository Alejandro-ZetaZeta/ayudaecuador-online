import type { PreviewCenter } from '../types/sitedeck';

export interface CenterPinPalette {
  background: string;
  borderColor: string;
  glyphColor: string;
  glyph: string;
}

export function centerPinPalette(
  center: Pick<PreviewCenter, 'operational_status' | 'needs'>
): CenterPinPalette {
  const hasCritical = (center.needs ?? []).some((need) => need.urgency === 'critica');
  if (center.operational_status === 'saturado') {
    return { background: '#7a4b00', borderColor: '#ffffff', glyphColor: '#ffffff', glyph: 'S' };
  }
  if (center.operational_status === 'cerrado_temporal') {
    return { background: '#5f6b7d', borderColor: '#ffffff', glyphColor: '#ffffff', glyph: 'C' };
  }
  if (hasCritical) {
    return { background: '#b91c1c', borderColor: '#ffffff', glyphColor: '#ffffff', glyph: '!' };
  }
  return { background: '#0a4a9e', borderColor: '#ffffff', glyphColor: '#ffffff', glyph: '+' };
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const earthRadiusKm = 6371;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildOsmDirectionsUrl(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
): string {
  const route = `${origin.lat},${origin.lng};${destination.lat},${destination.lng}`;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(route)}`;
}
