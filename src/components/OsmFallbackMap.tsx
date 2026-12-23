import { useEffect, useMemo, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation } from 'lucide-react';
import type { DonorOriginOption, PreviewCenter } from '../types/sitedeck';
import { INFRA_CATEGORY_LABELS, type InfrastructureReport } from './InfrastructureReportsPanel';
import { roadStaleNotice } from '../lib/situation';
import {
  buildOsmDirectionsUrl,
  centerPinPalette,
  haversineKm,
  type CenterPinPalette,
} from '../lib/osmFallback';

export interface OsmFallbackMapProps {
  centers: PreviewCenter[];
  infrastructureReports?: InfrastructureReport[];
  selectedCenter: PreviewCenter | null;
  donorOrigin: DonorOriginOption;
  routeTargetSlug: string | null;
  onSelectCenter: (center: PreviewCenter) => void;
  onOpenDrawer: (center: PreviewCenter) => void;
  onOpenInfraReport?: (report: InfrastructureReport) => void;
  onRequestRoute: (center: PreviewCenter) => void;
  onClearRoute: () => void;
}

const INITIAL_CENTER: [number, number] = [-1.45, -78.6];
const INITIAL_ZOOM = 6;

function makeCircleIcon(palette: CenterPinPalette, selected = false): L.DivIcon {
  const el = document.createElement('span');
  el.textContent = palette.glyph;
  el.style.cssText = [
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'width:24px',
    'height:24px',
    'border-radius:9999px',
    `background:${selected ? '#1f2933' : palette.background}`,
    `border:2px solid ${palette.borderColor}`,
    `color:${palette.glyphColor}`,
    'font-weight:700',
    'font-size:12px',
    'line-height:1',
    'box-shadow:0 2px 6px rgba(28,25,23,0.35)',
  ].join(';');
  return L.divIcon({
    className: 'ayudaec-osm-pin',
    html: el,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
}

function makeNeedsChip(center: PreviewCenter): HTMLElement | null {
  const need = center.needs?.[0];
  if (!need) return null;
  const chip = document.createElement('div');
  chip.style.cssText =
    'margin:6px 0 0;padding:5px 7px;border-radius:4px;border:1px solid #e7e5e4;background:#fafaf9;font-size:11px;line-height:1.35;color:#1c1917;';
  const urgency = document.createElement('strong');
  urgency.textContent = `${need.urgency}:`;
  urgency.style.color = need.urgency === 'critica' ? '#b91c1c' : '#92400e';
  chip.append(urgency, document.createTextNode(` ${need.item_name} (${need.quantity_needed})`));
  return chip;
}

function makeActionButton(
  label: string,
  background: string,
  onClick: () => void
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.style.cssText = `padding:4px 9px;border:0;border-radius:4px;background:${background};color:#ffffff;font-size:11px;font-weight:600;cursor:pointer;`;
  button.addEventListener('click', onClick);
  return button;
}

function buildCenterPopup(
  center: PreviewCenter,
  onOpenDrawer: (center: PreviewCenter) => void,
  onRequestRoute: (center: PreviewCenter) => void
): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'max-width:260px;margin:0;color:#1c1917;line-height:1.35;';

  const meta = document.createElement('div');
  meta.textContent = `${center.province} · ${center.canton} · ${center.operational_status}`;
  meta.style.cssText = 'font-size:11px;font-weight:500;color:#78716c;';

  const title = document.createElement('div');
  title.textContent = center.name;
  title.style.cssText = 'margin:2px 0 0;font-size:14px;font-weight:700;color:#0c0a09;line-height:1.25;';

  const address = document.createElement('div');
  address.textContent = center.address_line;
  address.style.cssText = 'margin:2px 0 0;font-size:11px;color:#57534e;';

  root.append(meta, title, address);

  const chip = makeNeedsChip(center);
  if (chip) root.append(chip);

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;';
  actions.append(
    makeActionButton('Abrir ficha', '#0e1726', () => onOpenDrawer(center)),
    makeActionButton('Trazar ruta', '#0a4a9e', () => onRequestRoute(center))
  );
  root.append(actions);
  return root;
}

function buildInfraPopup(
  report: InfrastructureReport,
  onOpenInfraReport?: (report: InfrastructureReport) => void
): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'max-width:260px;margin:0;color:#1c1917;line-height:1.35;';

  const meta = document.createElement('div');
  meta.textContent = `${report.folio} · ${INFRA_CATEGORY_LABELS[report.category]}`;
  meta.style.cssText = 'font-size:11px;font-weight:500;color:#92400e;';

  const title = document.createElement('div');
  title.textContent = report.title;
  title.style.cssText = 'margin:2px 0 0;font-size:14px;font-weight:700;color:#0c0a09;line-height:1.25;';

  const subtitle = document.createElement('div');
  subtitle.textContent = `${report.canton}, ${report.province} · ${report.status}`;
  subtitle.style.cssText = 'margin:2px 0 0;font-size:11px;color:#57534e;';

  const description = document.createElement('div');
  description.textContent = report.description;
  description.style.cssText = 'margin:4px 0 0;font-size:11px;color:#44403c;';

  root.append(meta, title, subtitle);
  const staleText = roadStaleNotice(report);
  if (staleText) {
    const stale = document.createElement('div');
    stale.textContent = staleText;
    stale.style.cssText = 'margin:2px 0 0;font-size:11px;font-weight:600;color:#92400e;';
    root.append(stale);
  }
  root.append(description);
  if (onOpenInfraReport) {
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
    actions.append(
      makeActionButton('Abrir ficha completa', '#0e1726', () => onOpenInfraReport(report))
    );
    root.append(actions);
  }
  return root;
}

export default function OsmFallbackMap({
  centers,
  infrastructureReports = [],
  selectedCenter,
  donorOrigin,
  routeTargetSlug,
  onSelectCenter,
  onOpenDrawer,
  onOpenInfraReport,
  onRequestRoute,
  onClearRoute,
}: OsmFallbackMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const centersLayerRef = useRef<L.LayerGroup | null>(null);
  const infraLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const callbacksRef = useRef({ onSelectCenter, onOpenDrawer, onOpenInfraReport, onRequestRoute });
  const selectedSlugRef = useRef<string | null>(null);
  const highlightedSlugRef = useRef<string | null>(null);
  const initialSelectionHandledRef = useRef(false);
  const lastSelectionSlugRef = useRef<string | null>(null);

  useEffect(() => {
    callbacksRef.current = { onSelectCenter, onOpenDrawer, onOpenInfraReport, onRequestRoute };
  }, [onSelectCenter, onOpenDrawer, onOpenInfraReport, onRequestRoute]);

  const selectedSlug = selectedCenter?.slug ?? null;
  selectedSlugRef.current = selectedSlug;

  const routeTargetCenter = useMemo(
    () => centers.find((center) => center.slug === routeTargetSlug) || null,
    [centers, routeTargetSlug]
  );

  const routeDistanceKm = useMemo(() => {
    if (!routeTargetCenter) return null;
    return haversineKm(
      donorOrigin.lat,
      donorOrigin.lng,
      routeTargetCenter.latitude,
      routeTargetCenter.longitude
    );
  }, [donorOrigin.lat, donorOrigin.lng, routeTargetCenter]);

  // Crea el mapa una sola vez.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: INITIAL_CENTER,
      zoom: INITIAL_ZOOM,
      minZoom: 5,
      maxZoom: 19,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);

    centersLayerRef.current = L.layerGroup().addTo(map);
    infraLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(container);
    }
    const frame = window.requestAnimationFrame(() => map.invalidateSize());

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      centersLayerRef.current = null;
      infraLayerRef.current = null;
      routeLayerRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Centros verificados.
  useEffect(() => {
    const map = mapRef.current;
    const layer = centersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();

    for (const center of centers) {
      if (!Number.isFinite(center.latitude) || !Number.isFinite(center.longitude)) continue;
      const palette = centerPinPalette(center);
      const isSelected = selectedSlugRef.current === center.slug;
      const marker = L.marker([center.latitude, center.longitude], {
        icon: makeCircleIcon(palette, isSelected),
        title: `${center.name} (${center.canton}, ${center.province})`,
        keyboard: true,
        riseOnHover: true,
      });
      marker.bindPopup(
        () =>
          buildCenterPopup(
            center,
            (value) => callbacksRef.current.onOpenDrawer(value),
            (value) => callbacksRef.current.onRequestRoute(value)
          ),
        { maxWidth: 280, minWidth: 220, autoPan: true }
      );
      marker.on('click', () => callbacksRef.current.onSelectCenter(center));
      marker.addTo(layer);
      markersRef.current.set(center.slug, marker);
    }

    if (centers.length > 0 && !selectedSlugRef.current && !routeTargetSlug) {
      // Galápagos está a 1.000 km: solo se encuadra si no hay nada en el continente.
      const continental = centers.filter((center) => center.longitude > -85);
      const mainland = continental.length ? continental : centers;
      const bounds = L.latLngBounds(
        mainland
          .filter((center) => Number.isFinite(center.latitude) && Number.isFinite(center.longitude))
          .map((center) => [center.latitude, center.longitude] as [number, number])
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 10, animate: false });
      }
    }
  }, [centers, routeTargetSlug]);

  // Vías y alertas de infraestructura.
  useEffect(() => {
    const layer = infraLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const report of infrastructureReports) {
      if (!Number.isFinite(report.latitude) || !Number.isFinite(report.longitude)) continue;
      const palette: CenterPinPalette = {
        background: report.urgency === 'critica' ? '#7c2d12' : '#4338ca',
        borderColor: '#f4f1ea',
        glyphColor: '#ffffff',
        glyph: 'I',
      };
      const marker = L.marker([report.latitude, report.longitude], {
        icon: makeCircleIcon(palette),
        title: `${report.folio}: ${report.title}`,
        keyboard: true,
        riseOnHover: true,
      });
      marker.bindPopup(
        () =>
          buildInfraPopup(report, (value) => callbacksRef.current.onOpenInfraReport?.(value)),
        { maxWidth: 280, minWidth: 220, autoPan: true }
      );
      marker.addTo(layer);
    }
  }, [infrastructureReports]);

  // Al seleccionar una tarjeta o un centro, mueve el mapa y destaca su pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const previousSlug = highlightedSlugRef.current;
    if (previousSlug && previousSlug !== selectedSlug) {
      const previousCenter = centers.find((item) => item.slug === previousSlug);
      const previousMarker = markersRef.current.get(previousSlug);
      if (previousCenter && previousMarker) {
        previousMarker.setIcon(makeCircleIcon(centerPinPalette(previousCenter), false));
        previousMarker.setZIndexOffset(0);
      }
      highlightedSlugRef.current = null;
    }

    if (!selectedSlug || routeTargetSlug) {
      if (!selectedSlug) lastSelectionSlugRef.current = null;
      return;
    }
    const center = centers.find((item) => item.slug === selectedSlug);
    const marker = markersRef.current.get(selectedSlug);
    if (!center || !marker) return;

    marker.setIcon(makeCircleIcon(centerPinPalette(center), true));
    marker.setZIndexOffset(1000);
    highlightedSlugRef.current = selectedSlug;

    // En la primera carga, o cuando solo llegan datos nuevos sin cambiar la
    // selección, se conserva la vista nacional. El zoom ocurre cuando la
    // persona elige otro centro o una tarjeta.
    const isInitialRun = !initialSelectionHandledRef.current;
    initialSelectionHandledRef.current = true;
    const selectionChanged = lastSelectionSlugRef.current !== selectedSlug;
    lastSelectionSlugRef.current = selectedSlug;
    if (isInitialRun || !selectionChanged) return;

    map.setView(
      [center.latitude, center.longitude],
      Math.max(map.getZoom() ?? INITIAL_ZOOM, 9),
      { animate: false }
    );
  }, [selectedSlug, routeTargetSlug, centers]);

  // Ruta directa entre el origen logístico y el centro destino.
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!routeTargetCenter) return;

    const originIcon = makeCircleIcon(
      { background: '#0f172a', borderColor: '#ffffff', glyphColor: '#ffffff', glyph: 'O' },
      false
    );
    L.marker([donorOrigin.lat, donorOrigin.lng], {
      icon: originIcon,
      title: `Origen logístico: ${donorOrigin.label}`,
      keyboard: false,
    }).addTo(layer);

    L.polyline(
      [
        [donorOrigin.lat, donorOrigin.lng],
        [routeTargetCenter.latitude, routeTargetCenter.longitude],
      ],
      { color: '#0a4a9e', weight: 4, opacity: 0.9, dashArray: '8 8' }
    ).addTo(layer);

    const bounds = L.latLngBounds([
      [donorOrigin.lat, donorOrigin.lng],
      [routeTargetCenter.latitude, routeTargetCenter.longitude],
    ]);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 11, animate: false });
    }
  }, [routeTargetCenter, donorOrigin.lat, donorOrigin.lng, donorOrigin.label]);

  const directionsUrl =
    routeTargetCenter && routeDistanceKm !== null
      ? buildOsmDirectionsUrl(donorOrigin, {
          lat: routeTargetCenter.latitude,
          lng: routeTargetCenter.longitude,
        })
      : null;

  return (
    <div className="space-y-2.5">
      <div className="relative h-[460px] lg:h-[580px] w-full rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
        <div
          ref={containerRef}
          className="absolute inset-0"
          role="application"
          aria-label="Mapa de centros verificados con OpenStreetMap"
        />

        {routeTargetCenter && routeDistanceKm !== null && directionsUrl ? (
          <div className="absolute top-3 right-3 z-[1000] max-w-[290px] rounded-lg border border-stone-300 bg-white/95 backdrop-blur px-3.5 py-2.5 shadow-md text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ruta logística de entrega</span>
            </div>
            <div className="text-stone-700">
              {donorOrigin.label} → <strong>{routeTargetCenter.canton}</strong>
            </div>
            <div className="font-mono text-stone-950 font-semibold tabular-nums">
              {Math.round(routeDistanceKm)} km en línea recta
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={directionsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded bg-[#0a4a9e] px-2.5 py-1 font-semibold text-white hover:bg-[#083a7c]"
              >
                Indicaciones en OpenStreetMap
              </a>
              <button
                type="button"
                onClick={onClearRoute}
                className="text-[11px] font-medium text-stone-500 hover:text-stone-900 underline cursor-pointer"
              >
                Limpiar
              </button>
            </div>
          </div>
        ) : (
          <div className="pointer-events-none absolute top-3 right-3 z-[1000] rounded-md border border-stone-200 bg-white/90 backdrop-blur px-2.5 py-1 text-[11px] font-medium text-stone-600">
            Mapa: OpenStreetMap
          </div>
        )}

        <div className="pointer-events-none absolute bottom-7 left-3 right-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="pointer-events-auto bg-[var(--surface-panel)]/95 backdrop-blur border border-[var(--border-hairline)] rounded-lg px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-700" aria-hidden="true" />
              <span>Crítico activo</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0a4a9e]" aria-hidden="true" />
              <span>Activo</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#7a4b00]" aria-hidden="true" />
              <span>Saturado</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-700" aria-hidden="true" />
              <span>Infraestructura ({infrastructureReports.length})</span>
            </span>
            <span className="text-[var(--ink-muted)]">·</span>
            <span className="text-[var(--ink-muted)]">Complementaria al ECU 911</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 px-1">
        <span className="inline-flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
          <span>
            Origen logístico seleccionado:{' '}
            <strong className="text-stone-800">{donorOrigin.label}</strong>
          </span>
        </span>
        <span>Haz clic en cualquier pin o tarjeta para ver déficit y trazar ruta de entrega.</span>
      </div>
    </div>
  );
}
