import { useEffect, useMemo, useState } from 'react';
import { CircleSlash, Package, TriangleAlert } from 'lucide-react';
import {
  AdvancedMarker, APILoadingStatus, APIProvider, Map as GoogleMap, useApiLoadingStatus, useMap,
} from '@vis.gl/react-google-maps';
import { useUiPreferences } from '../context/UiPreferencesContext';
import type { LatLng } from '../data/roadStretches';
import type { Point } from './data';
import { COUNTRY, group, LINE, mean, STREET_ZOOM, stretchOf, toFrame, type MapPoint, type PublicMapProps } from './mapShared';

const ICON = { center: Package, closed: CircleSlash, trouble: TriangleAlert };
const CENTERED: [string, string] = ['50%', '50%'];

const toPoints = (path: LatLng[]): Point[] => path.map(([lat, lng]) => ({ lat, lng }));

/** Límites calculados aquí: si Google rechaza la clave, sus objetos llegan vacíos. */
function frame(map: google.maps.Map, points: Point[]) {
  if (!points.length) return;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const box = { south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) };
  // Puntos casi iguales acercarían el mapa hasta una sola cuadra.
  if (Math.max(box.north - box.south, box.east - box.west) < 0.02) {
    map.setCenter({ lat: (box.north + box.south) / 2, lng: (box.east + box.west) / 2 });
    map.setZoom(Math.max(14, map.getZoom() ?? 0));
  } else map.fitBounds(box, 48);
}

function Camera({ points, fit, selected }: { points: MapPoint[]; fit?: number; selected?: string | null }) {
  const map = useMap();
  const framed = toFrame(points, fit);
  const key = framed.map((p) => p.id).join();

  useEffect(() => {
    if (!map) return;
    if (framed.length) frame(map, framed);
    else {
      map.setCenter(COUNTRY);
      map.setZoom(7);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  useEffect(() => {
    const target = points.find((p) => p.id === selected);
    if (!map || !target) return;
    const stretch = stretchOf(target);
    if (stretch) {
      frame(map, toPoints(stretch.focus ?? stretch.path));
      return;
    }
    map.panTo({ lat: target.lat, lng: target.lng });
    if ((map.getZoom() ?? 0) < STREET_ZOOM) map.setZoom(STREET_ZOOM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selected]);
  return null;
}

/** El tramo real de cada vía. Un punto solo haría creer que se conoce el lugar exacto. */
function Stretches({ points, selected, onSelect }: { points: MapPoint[]; selected?: string | null; onSelect: (id: string) => void }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !window.google?.maps?.Polyline) return;
    const lines = points.flatMap((p) => {
      const stretch = stretchOf(p);
      if (!stretch) return [];
      const on = p.id === selected;
      const draw = (path: LatLng[], strokeColor: string, strokeWeight: number, zIndex: number, strokeOpacity = 1) => {
        const line = new google.maps.Polyline({ map, path: toPoints(path), strokeColor, strokeWeight, strokeOpacity, zIndex });
        line.addListener('click', () => onSelect(p.id));
        return line;
      };
      const base = on ? 100 : 1;
      const strong = stretch.focus ?? stretch.path;
      return [
        ...(stretch.focus ? [draw(stretch.path, LINE[p.kind], on ? 5 : 3, base, 0.45)] : []),
        draw(strong, '#ffffff', on ? 13 : 8, base + 1),
        draw(strong, LINE[p.kind], on ? 8 : 4, base + 2),
      ];
    });
    return () => lines.forEach((line) => {
      google.maps.event.clearInstanceListeners(line);
      line.setMap(null);
    });
  }, [map, points, selected, onSelect]);
  return null;
}

function Pins({
  points, selected, onSelect,
}: { points: MapPoint[]; selected?: string | null; onSelect: (id: string) => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(7);
  useEffect(() => {
    if (!map) return;
    const read = () => setZoom(Math.round(map.getZoom() ?? 7));
    read();
    const listener = map.addListener('zoom_changed', read);
    return () => listener?.remove();
  }, [map]);
  const groups = useMemo(() => group(points, zoom, selected), [points, zoom, selected]);
  return groups.map((members) => {
    const [first] = members;
    if (members.length > 1) {
      return (
        <AdvancedMarker
          key={members.map((m) => m.id).join()}
          position={mean(members)}
          anchorPoint={CENTERED}
          zIndex={10 + members.length}
          title={`${members.length} lugares. Toca para acercar.`}
          onClick={() => map && frame(map, members)}
        >
          <span className={`pub-pin pub-pin--${first.kind} pub-pin--group`}>{members.length}</span>
        </AdvancedMarker>
      );
    }
    const Icon = ICON[first.kind];
    const on = first.id === selected;
    // La vía elegida se muestra como tramo, sin un punto que parezca exacto.
    if (on && stretchOf(first)) return null;
    return (
      <AdvancedMarker
        key={first.id}
        position={{ lat: first.lat, lng: first.lng }}
        anchorPoint={CENTERED}
        zIndex={on ? 1000 : 1}
        title={first.title}
        onClick={() => onSelect(first.id)}
      >
        <span className={`pub-pin pub-pin--${first.kind}${on ? ' pub-pin--on' : ''}`}>
          <Icon size={on ? 26 : 19} strokeWidth={2.5} aria-hidden="true" />
        </span>
      </AdvancedMarker>
    );
  });
}

function Watch({ onFail }: { onFail: () => void }) {
  const status = useApiLoadingStatus();
  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) onFail();
  }, [status, onFail]);
  return null;
}

export default function PublicMap({
  points, from, fit, selected, onSelect, onFail, wheelZoom,
}: PublicMapProps) {
  const { resolvedTheme } = useUiPreferences();
  return (
    <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY} language="es" region="EC">
      <Watch onFail={onFail} />
      <GoogleMap
        mapId="DEMO_MAP_ID"
        colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
        defaultCenter={COUNTRY}
        defaultZoom={7}
        gestureHandling={wheelZoom ? 'greedy' : 'cooperative'}
        clickableIcons={false}
        disableDefaultUI
        zoomControl
      >
        <Camera points={points} fit={fit} selected={selected} />
        <Stretches points={points} selected={selected} onSelect={onSelect} />
        <Pins points={points} selected={selected} onSelect={onSelect} />
        {from && (
          <AdvancedMarker position={{ lat: from.lat, lng: from.lng }} anchorPoint={CENTERED} title="Tu ubicación" zIndex={500}>
            <span className="pub-pin-me" />
          </AdvancedMarker>
        )}
      </GoogleMap>
    </APIProvider>
  );
}
