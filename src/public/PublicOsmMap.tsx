import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '../data/roadStretches';
import type { Point } from './data';
import { COUNTRY, group, LINE, mean, STREET_ZOOM, stretchOf, toFrame, type PublicMapProps } from './mapShared';

const SIGN = { center: '+', closed: '×', trouble: '!' };

function frame(map: L.Map, points: Point[]) {
  if (points.length) map.fitBounds(points.map((p) => [p.lat, p.lng] as LatLng), { padding: [48, 48], maxZoom: STREET_ZOOM, animate: false });
}

function pin(className: string, text: string, size: number): L.DivIcon {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  // Un lector de pantalla lee el nombre del lugar (title), no el signo.
  el.setAttribute('aria-hidden', 'true');
  return L.divIcon({ className: '', html: el, iconSize: [size, size] });
}

/** Mapa sin clave ni costo: se usa cuando no hay clave de Google o Google falla. */
export default function PublicOsmMap({ points, from, fit, selected, onSelect, wheelZoom }: PublicMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [zoom, setZoom] = useState(7);

  useEffect(() => {
    const made = L.map(box.current!, { center: COUNTRY, zoom: 7, minZoom: 5, maxZoom: 19, zoomSnap: 0.5, scrollWheelZoom: wheelZoom });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(made);
    // Las líneas de las vías repiten lo que ya dicen los puntos y la lista.
    made.getPane('overlayPane')!.setAttribute('aria-hidden', 'true');
    made.on('zoomend', () => setZoom(made.getZoom()));
    const resize = new ResizeObserver(() => made.invalidateSize({ animate: false }));
    resize.observe(box.current!);
    setMap(made);
    return () => {
      resize.disconnect();
      made.remove();
      setMap(null);
    };
  }, [wheelZoom]);

  const framed = toFrame(points, fit);
  const key = framed.map((p) => p.id).join();
  useEffect(() => {
    if (!map) return;
    if (framed.length) frame(map, framed);
    else map.setView(COUNTRY, 7, { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  useEffect(() => {
    const target = points.find((p) => p.id === selected);
    if (!map || !target) return;
    const stretch = stretchOf(target);
    if (stretch) frame(map, (stretch.focus ?? stretch.path).map(([lat, lng]) => ({ lat, lng })));
    else map.setView(target, Math.max(map.getZoom(), STREET_ZOOM), { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selected]);

  useEffect(() => {
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    // El tramo real de cada vía; el elegido se dibuja al final, encima de los demás.
    for (const p of [...points].sort((a, b) => Number(a.id === selected) - Number(b.id === selected))) {
      const stretch = stretchOf(p);
      if (!stretch) continue;
      const on = p.id === selected;
      const draw = (path: LatLng[], color: string, weight: number, opacity = 1) =>
        L.polyline(path, { color, weight, opacity }).on('click', () => onSelect(p.id)).addTo(layer);
      const strong = stretch.focus ?? stretch.path;
      if (stretch.focus) draw(stretch.path, LINE[p.kind], on ? 5 : 3, 0.45);
      draw(strong, '#ffffff', on ? 13 : 8);
      draw(strong, LINE[p.kind], on ? 8 : 4);
    }
    for (const members of group(points, zoom, selected)) {
      const [first] = members;
      if (members.length > 1) {
        L.marker(mean(members), { icon: pin(`pub-pin pub-pin--${first.kind} pub-pin--group`, String(members.length), 44), title: `${members.length} lugares. Toca para acercar.` })
          .on('click', () => frame(map, members))
          .addTo(layer);
        continue;
      }
      const on = first.id === selected;
      // La vía elegida se muestra como tramo, sin un punto que parezca exacto.
      if (on && stretchOf(first)) continue;
      L.marker(first, { icon: pin(`pub-pin pub-pin--${first.kind}${on ? ' pub-pin--on' : ''}`, SIGN[first.kind], on ? 52 : 36), title: first.title, zIndexOffset: on ? 1000 : 0 })
        .on('click', () => onSelect(first.id))
        .addTo(layer);
    }
    if (from) L.marker(from, { icon: pin('pub-pin-me', '', 20), title: 'Tu ubicación', zIndexOffset: 500 }).addTo(layer);
    return () => {
      layer.remove();
    };
  }, [map, points, zoom, selected, from, onSelect]);

  return <div ref={box} style={{ height: '100%', isolation: 'isolate' }} />;
}
