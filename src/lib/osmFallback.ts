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
