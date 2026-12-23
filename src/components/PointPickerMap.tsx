import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PRECISE_ZOOM, type PickedPoint } from '../lib/pickPoint';

const PIN = L.divIcon({
  className: '',
  html: '<svg width="40" height="50" viewBox="0 0 40 50" aria-hidden="true"><path d="M20 48S37 30 37 18a17 17 0 1 0-34 0c0 12 17 30 17 30z" fill="#ffc91f" stroke="#0e1726" stroke-width="3"/><circle cx="20" cy="18" r="6" fill="#0e1726"/></svg>',
  iconSize: [40, 50],
  iconAnchor: [20, 48],
});

/** Mapa para tocar un lugar. De lejos, cada toque acerca; de cerca, pone el pin, que se puede arrastrar. */
export default function PointPickerMap({ view, value, onPick, onCloser }: {
  /** Dónde mirar. Cada objeto nuevo mueve el mapa. */
  view: { lat: number; lng: number; zoom: number };
  value: PickedPoint | null;
  onPick: (point: PickedPoint) => void;
  onCloser: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pin = useRef<L.Marker | null>(null);
  const callbacks = useRef({ onPick, onCloser });
  callbacks.current = { onPick, onCloser };

  useEffect(() => {
    const m = L.map(box.current!, { center: [view.lat, view.lng], zoom: view.zoom, minZoom: 5, maxZoom: 19 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    m.on('click', ({ latlng }: L.LeafletMouseEvent) => {
      if (m.getZoom() < PRECISE_ZOOM) {
        m.setView(latlng, Math.min(m.getZoom() + 4, PRECISE_ZOOM + 1));
        callbacks.current.onCloser();
      } else callbacks.current.onPick({ lat: latlng.lat, lng: latlng.lng });
    });
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current!);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      pin.current = null;
    };
    // El mapa se crea una sola vez; los cambios de `view` los aplica el siguiente efecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    map.current?.setView([view.lat, view.lng], view.zoom, { animate: false });
  }, [view]);

  useEffect(() => {
    if (!value) {
      pin.current?.remove();
      pin.current = null;
    } else if (pin.current) {
      pin.current.setLatLng(value);
    } else {
      const marker = L.marker(value, { icon: PIN, draggable: true, title: 'Tu centro. Arrástralo para corregir.' }).addTo(map.current!);
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng();
        callbacks.current.onPick({ lat, lng });
      });
      pin.current = marker;
    }
  }, [value]);

  // isolate: las capas del mapa no tapan el menú ni la barra de arriba
  return <div ref={box} role="application" aria-label="Mapa para marcar dónde está el centro" className="isolate w-full rounded-xl border-2 border-[#5f6b7d]" style={{ height: 'min(26rem, 60vh)' }} />;
}
