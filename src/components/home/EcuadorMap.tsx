import { useMemo } from 'react';
import {
  ECUADOR_MAP_VIEWBOX,
  GALAPAGOS_INSET,
  PROVINCE_SHAPES,
  projectLatLng,
} from '../../data/ecuadorProvinces';
import type { EmergencyAlertLevel } from '../../types/sitedeck';

export interface MapPoint {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}

interface EcuadorMapProps {
  points: MapPoint[];
  roads?: MapPoint[];
  /** Nivel de alerta más alto por provincia. */
  alertLevels?: Map<string, EmergencyAlertLevel>;
  selectedProvince?: string;
  selectedPointId?: string | null;
  onSelectProvince?: (province: string) => void;
  onSelectPoint?: (id: string) => void;
  summary: string;
  className?: string;
}

const LEVEL_FILL: Partial<Record<EmergencyAlertLevel, string>> = {
  roja: 'var(--alert-red-map)',
  naranja: 'var(--alert-orange-map)',
  amarilla: 'var(--alert-orange-map)',
};

function LegendItem({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="inline-flex items-center gap-2">
      <span className="inline-flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
        {swatch}
      </span>
      {children}
    </li>
  );
}

/**
 * Mapa de Ecuador dibujado en SVG: no pide clave, no descarga teselas y funciona sin señal.
 * El ratón y el toque son un atajo; cada pantalla ofrece el mismo filtro con un control nativo.
 */
export default function EcuadorMap({
  points,
  roads = [],
  alertLevels,
  selectedProvince = '',
  selectedPointId = null,
  onSelectProvince,
  onSelectPoint,
  summary,
  className = '',
}: EcuadorMapProps) {
  const place = (items: MapPoint[]) =>
    items.flatMap((item) => {
      const pos = projectLatLng(item.latitude, item.longitude);
      return pos ? [{ ...item, ...pos }] : [];
    });
  const placedPoints = useMemo(() => place(points), [points]);
  const placedRoads = useMemo(() => place(roads), [roads]);

  const selectedShape = PROVINCE_SHAPES.find((shape) => shape.name === selectedProvince);
  const levels = new Set(alertLevels?.values());

  return (
    <figure className={`m-0 ${className}`}>
      <svg
        viewBox={`0 0 ${ECUADOR_MAP_VIEWBOX.width} ${ECUADOR_MAP_VIEWBOX.height}`}
        role="img"
        aria-label={summary}
        className="block h-auto w-full select-none"
      >
        <rect
          {...GALAPAGOS_INSET}
          rx={8}
          fill="transparent"
          stroke="var(--border-strong)"
          className={onSelectProvince ? 'cursor-pointer' : undefined}
          onClick={() => onSelectProvince?.(selectedProvince === 'Galápagos' ? '' : 'Galápagos')}
        />
        <g strokeLinejoin="round">
          {PROVINCE_SHAPES.map((shape) => {
            const level = alertLevels?.get(shape.name);
            return (
              <path
                key={shape.name}
                d={shape.d}
                fillRule="evenodd"
                fill={(level && LEVEL_FILL[level]) || 'var(--map-land)'}
                stroke="var(--surface-canvas)"
                strokeWidth={1.25}
                className={onSelectProvince ? 'cursor-pointer transition-[filter] hover:brightness-95' : undefined}
                onClick={() => onSelectProvince?.(shape.name === selectedProvince ? '' : shape.name)}
              >
                <title>{shape.name}</title>
              </path>
            );
          })}
        </g>

        {selectedShape && (
          <path
            d={selectedShape.d}
            fill="none"
            stroke="var(--ink-primary)"
            strokeWidth={2.5}
            strokeLinejoin="round"
            className="pointer-events-none"
          />
        )}

        <g className={onSelectPoint ? undefined : 'pointer-events-none'}>
          {placedPoints.map((point) => {
            const selected = point.id === selectedPointId;
            return (
              <circle
                key={point.id}
                cx={point.x}
                cy={point.y}
                r={selected ? 8 : 4.25}
                fill="var(--accent)"
                stroke="var(--surface-elevated)"
                strokeWidth={selected ? 3 : 1.5}
                className={onSelectPoint ? 'cursor-pointer' : undefined}
                onClick={() => onSelectPoint?.(point.id)}
              >
                <title>{point.label}</title>
              </circle>
            );
          })}
        </g>

        <g className="pointer-events-none">
          {placedRoads.map((road) => (
            <g key={road.id} transform={`translate(${road.x} ${road.y})`}>
              <rect
                x={-7}
                y={-7}
                width={14}
                height={14}
                rx={2.5}
                transform="rotate(45)"
                fill="var(--alert-red)"
                stroke="var(--surface-elevated)"
                strokeWidth={1.75}
              />
              <path d="M-2.8-2.8 2.8 2.8M2.8-2.8-2.8 2.8" stroke="var(--surface-elevated)" strokeWidth={1.9} strokeLinecap="round" />
            </g>
          ))}
        </g>
      </svg>

      <figcaption>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 pt-3 text-[0.8125rem] text-[var(--ink-secondary)]">
          <LegendItem swatch={<span className="size-2.5 rounded-full bg-[var(--accent)]" />}>Punto de donación</LegendItem>
          {placedRoads.length > 0 && (
            <LegendItem swatch={<span className="size-2.5 rotate-45 rounded-[2px] bg-[var(--alert-red)]" />}>
              Vía o puente afectado (ubicación aproximada)
            </LegendItem>
          )}
          {levels.has('roja') && (
            <LegendItem swatch={<span className="size-3.5 rounded-[3px] bg-[var(--alert-red-map)]" />}>Alerta roja</LegendItem>
          )}
          {(levels.has('naranja') || levels.has('amarilla')) && (
            <LegendItem swatch={<span className="size-3.5 rounded-[3px] bg-[var(--alert-orange-map)]" />}>
              Alerta naranja o amarilla
            </LegendItem>
          )}
        </ul>
      </figcaption>
    </figure>
  );
}
