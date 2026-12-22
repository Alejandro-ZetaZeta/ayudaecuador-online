import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  AdvancedMarkerProps,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Route as RouteIcon } from 'lucide-react';
import type { DonorOriginOption, PreviewCenter } from '../types/sitedeck';
import EcuadorMap from './home/EcuadorMap';
import { INFRA_CATEGORY_LABELS, type InfrastructureReport } from './InfrastructureReportsPanel';

type AdvancedMarkerInstance = google.maps.marker.AdvancedMarkerElement;
type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

interface RouteMetrics {
  centerSlug: string;
  originLabel: string;
  distanceKm: number;
  durationMinutes: number;
}

interface HumanitarianMapDeckProps {
  centers: PreviewCenter[];
  infrastructureReports?: InfrastructureReport[];
  selectedCenter: PreviewCenter | null;
  hoveredSlug: string | null;
  donorOrigin: DonorOriginOption;
  routeTargetSlug: string | null;
  quotaExceeded: boolean;
  onSelectCenter: (center: PreviewCenter) => void;
  onOpenDrawer: (center: PreviewCenter) => void;
  onOpenInfraReport?: (report: InfrastructureReport) => void;
  onRequestRoute: (center: PreviewCenter) => void;
  onClearRoute: () => void;
  onRouteMetricsChange: (metrics: RouteMetrics | null) => void;
}

interface AdvancedMarkerWithRefProps extends AdvancedMarkerProps {
  onMarkerClick: (marker: AdvancedMarkerInstance) => void;
}

function AdvancedMarkerWithRef({
  children,
  onMarkerClick,
  ...advancedMarkerProps
}: AdvancedMarkerWithRefProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      onClick={() => {
        if (marker) {
          onMarkerClick(marker);
        }
      }}
      {...advancedMarkerProps}
    >
      {children}
    </AdvancedMarker>
  );
}

function MapViewportSync({
  centers,
  selectedSlug,
  routeActive,
}: {
  centers: PreviewCenter[];
  selectedSlug: string | null;
  routeActive: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || routeActive || centers.length === 0) return;

    if (selectedSlug) {
      const target = centers.find((c) => c.slug === selectedSlug);
      if (target) {
        map.panTo({ lat: target.latitude, lng: target.longitude });
        const currentZoom = map.getZoom() ?? 6;
        if (currentZoom < 9) {
          map.setZoom(10);
        }
        return;
      }
    }

    if (centers.length === 1) {
      map.panTo({ lat: centers[0].latitude, lng: centers[0].longitude });
      map.setZoom(11);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    centers.forEach((c) => bounds.extend({ lat: c.latitude, lng: c.longitude }));
    map.fitBounds(bounds, 48);
  }, [map, centers, selectedSlug, routeActive]);

  return null;
}

function RouteRenderer({
  originLat,
  originLng,
  originLabel,
  destLat,
  destLng,
  destSlug,
  onRouteComputed,
}: {
  originLat: number;
  originLng: number;
  originLabel: string;
  destLat: number;
  destLng: number;
  destSlug: string;
  onRouteComputed: (metrics: RouteMetrics | null, errorMsg: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const callbackRef = useRef(onRouteComputed);

  useEffect(() => {
    callbackRef.current = onRouteComputed;
  }, [onRouteComputed]);

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:DRIVING:${destSlug}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const route = routes?.[0];
        if (!route) {
          callbackRef.current(null, 'No se encontró ruta vehicular disponible entre origen y centro.');
          return;
        }

        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#047857',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport, 48);
        }

        const distanceMeters = route.distanceMeters ?? 0;
        const durationMillis = route.durationMillis ?? 0;
        callbackRef.current(
          {
            centerSlug: destSlug,
            originLabel,
            distanceKm: Math.round((distanceMeters / 1000) * 10) / 10,
            durationMinutes: Math.max(1, Math.round(durationMillis / 60000)),
          },
          null
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const rawMsg = error instanceof Error ? error.message : String(error ?? '');
        if (
          rawMsg.includes('RESOURCE_EXHAUSTED') ||
          rawMsg.includes('OVER_QUERY_LIMIT') ||
          rawMsg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        callbackRef.current(null, 'No se pudo calcular la ruta en este momento.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, originLabel, destLat, destLng, destSlug]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

const Z_INDEX_SELECTED = 1000;
const Z_INDEX_HOVER = 999;

export default function HumanitarianMapDeck({
  centers,
  infrastructureReports = [],
  selectedCenter,
  hoveredSlug,
  donorOrigin,
  routeTargetSlug,
  quotaExceeded,
  onSelectCenter,
  onOpenDrawer,
  onOpenInfraReport,
  onRequestRoute,
  onClearRoute,
  onRouteMetricsChange,
}: HumanitarianMapDeckProps) {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [markerAnchor, setMarkerAnchor] = useState<AdvancedMarkerInstance | null>(null);
  const [infoSlug, setInfoSlug] = useState<string | null>(null);
  const [infoInfraId, setInfoInfraId] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ title: string; subtitle: string; urgency: string } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [activeRouteMetrics, setActiveRouteMetrics] = useState<RouteMetrics | null>(null);

  const sortedCenters = useMemo(() => {
    return [...centers]
      .sort((a, b) => b.latitude - a.latitude)
      .map((center, idx) => ({ center, baseZ: idx + 1 }));
  }, [centers]);

  const activeInfoCenter = useMemo(
    () => centers.find((c) => c.slug === infoSlug) || null,
    [centers, infoSlug]
  );

  const activeInfoInfra = useMemo(
    () => infrastructureReports.find((r) => r.id === infoInfraId) || null,
    [infrastructureReports, infoInfraId]
  );

  const routeTargetCenter = useMemo(
    () => centers.find((c) => c.slug === routeTargetSlug) || null,
    [centers, routeTargetSlug]
  );

  useEffect(() => {
    if (!routeTargetSlug) {
      setActiveRouteMetrics(null);
      setRouteError(null);
      onRouteMetricsChange(null);
    }
  }, [routeTargetSlug, onRouteMetricsChange]);

  const handleMarkerClick = useCallback(
    (center: PreviewCenter, marker: AdvancedMarkerInstance) => {
      setInfoInfraId(null);
      setMarkerAnchor(marker);
      setInfoSlug(center.slug);
      onSelectCenter(center);
    },
    [onSelectCenter]
  );

  const handleInfraMarkerClick = useCallback(
    (report: InfrastructureReport, marker: AdvancedMarkerInstance) => {
      setInfoSlug(null);
      setMarkerAnchor(marker);
      setInfoInfraId(report.id);
    },
    []
  );

  const handleCloseInfoWindow = useCallback(() => {
    setInfoSlug(null);
    setInfoInfraId(null);
  }, []);

  const handleRouteResult = useCallback(
    (metrics: RouteMetrics | null, err: string | null) => {
      setActiveRouteMetrics(metrics);
      setRouteError(err);
      onRouteMetricsChange(metrics);
    },
    [onRouteMetricsChange]
  );

  const pinPalette = (center: PreviewCenter) => {
    const hasCritical = center.needs.some((n) => n.urgency === 'critica');
    if (center.operational_status === 'saturado') {
      return { background: '#b45309', borderColor: '#78350f', glyphColor: '#ffffff', glyph: 'S' };
    }
    if (center.operational_status === 'cerrado_temporal') {
      return { background: '#57534e', borderColor: '#292524', glyphColor: '#ffffff', glyph: 'C' };
    }
    if (hasCritical) {
      return { background: '#b91c1c', borderColor: '#7f1d1d', glyphColor: '#ffffff', glyph: '!' };
    }
    return { background: '#047857', borderColor: '#064e3b', glyphColor: '#ffffff', glyph: '+' };
  };

  if (!mapsApiKey) {
    return (
      <div className="space-y-3">
        <EcuadorMap
          points={centers.map((c) => ({ id: c.slug, label: c.name, latitude: c.latitude, longitude: c.longitude }))}
          roads={infrastructureReports
            .filter(
              (r) =>
                (r.category === 'via_colapsada' || r.category === 'puente_afectado') &&
                r.status !== 'atendido' &&
                r.status !== 'cerrado'
            )
            .map((r) => ({ id: r.id, label: r.title, latitude: r.latitude, longitude: r.longitude }))}
          selectedPointId={hoveredSlug ?? selectedCenter?.slug ?? null}
          onSelectPoint={(slug) => {
            const center = centers.find((c) => c.slug === slug);
            if (center) onSelectCenter(center);
          }}
          summary={`Mapa de Ecuador con ${centers.length} centros. La lista de centros contiene la misma información.`}
          className="mx-auto max-w-[40rem]"
        />
        <p className="text-[0.8125rem] leading-relaxed text-[var(--ink-muted)]">
          Mapa simplificado que funciona sin conexión. Muestra la ubicación aproximada, no las calles.
          {import.meta.env.DEV && (
            <>
              {' '}
              Para ver calles y rutas, configura <code>VITE_GOOGLE_MAPS_API_KEY</code>.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="relative h-[460px] lg:h-[580px] w-full rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
        <APIProvider
          apiKey={mapsApiKey}
          language="es"
          region="EC"
          libraries={['marker', 'routes']}
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: -1.45, lng: -78.6 }}
            defaultZoom={6}
            gestureHandling="greedy"
            mapTypeControl={false}
            streetViewControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="w-full h-full"
          >
            <MapViewportSync
              centers={centers}
              selectedSlug={selectedCenter?.slug ?? null}
              routeActive={Boolean(routeTargetCenter)}
            />

            {routeTargetCenter && (
              <>
                <AdvancedMarker
                  position={{ lat: donorOrigin.lat, lng: donorOrigin.lng }}
                  title={`Origen donante: ${donorOrigin.label}`}
                  zIndex={Z_INDEX_HOVER}
                >
                  <Pin
                    background="#0f172a"
                    borderColor="#ffffff"
                    glyphColor="#ffffff"
                    glyph="O"
                  />
                </AdvancedMarker>

                <RouteRenderer
                  originLat={donorOrigin.lat}
                  originLng={donorOrigin.lng}
                  originLabel={donorOrigin.label}
                  destLat={routeTargetCenter.latitude}
                  destLng={routeTargetCenter.longitude}
                  destSlug={routeTargetCenter.slug}
                  onRouteComputed={handleRouteResult}
                />
              </>
            )}

            {sortedCenters.map(({ center, baseZ }) => {
              const isSelected = selectedCenter?.slug === center.slug || routeTargetSlug === center.slug;
              const isHovered = hoveredSlug === center.slug;
              const zIndex = isSelected ? Z_INDEX_SELECTED : isHovered ? Z_INDEX_HOVER : baseZ;
              const palette = pinPalette(center);

              return (
                <AdvancedMarkerWithRef
                  key={center.slug}
                  position={{ lat: center.latitude, lng: center.longitude }}
                  title={`${center.name} (${center.canton}, ${center.province})`}
                  zIndex={zIndex}
                  onMarkerClick={(marker) => handleMarkerClick(center, marker)}
                >
                  <div
                    onMouseEnter={() =>
                      setHoverPreview({
                        title: center.name,
                        subtitle: `${center.canton}, ${center.province} · ${center.operational_status}`,
                        urgency: center.needs[0] ? `${center.needs[0].urgency}: ${center.needs[0].item_name}` : 'Centro verificado',
                      })
                    }
                    onMouseLeave={() => setHoverPreview(null)}
                  >
                    <Pin
                      background={isSelected ? '#1f2933' : palette.background}
                      borderColor={palette.borderColor}
                      glyphColor={palette.glyphColor}
                      glyph={palette.glyph}
                      scale={isSelected ? 1.2 : 1.0}
                    />
                  </div>
                </AdvancedMarkerWithRef>
              );
            })}

            {infrastructureReports.map((report) => {
              const isSelected = infoInfraId === report.id;
              return (
                <AdvancedMarkerWithRef
                  key={report.id}
                  position={{ lat: report.latitude, lng: report.longitude }}
                  title={`${report.folio}: ${report.title}`}
                  zIndex={isSelected ? Z_INDEX_SELECTED : 500}
                  onMarkerClick={(marker) => handleInfraMarkerClick(report, marker)}
                >
                  <div
                    onMouseEnter={() =>
                      setHoverPreview({
                        title: report.title,
                        subtitle: `${report.folio} · ${INFRA_CATEGORY_LABELS[report.category]} · ${report.status}`,
                        urgency: `Urgencia ${report.urgency} · ${report.canton}, ${report.province}`,
                      })
                    }
                    onMouseLeave={() => setHoverPreview(null)}
                  >
                    <Pin
                      background={report.urgency === 'critica' ? '#7c2d12' : '#4338ca'}
                      borderColor="#f4f1ea"
                      glyphColor="#ffffff"
                      glyph="I"
                      scale={isSelected ? 1.2 : 0.96}
                    />
                  </div>
                </AdvancedMarkerWithRef>
              );
            })}

            {activeInfoCenter && markerAnchor && (
              <InfoWindow
                anchor={markerAnchor}
                pixelOffset={[0, -4]}
                onCloseClick={handleCloseInfoWindow}
              >
                <div className="max-w-[260px] p-1 space-y-2 text-stone-900">
                  <div>
                    <div className="text-[11px] font-medium text-stone-500">
                      {activeInfoCenter.province} · {activeInfoCenter.canton} · {activeInfoCenter.operational_status}
                    </div>
                    <h4 className="text-sm font-bold text-stone-950 leading-snug mt-0.5">
                      {activeInfoCenter.name}
                    </h4>
                    <p className="text-[11px] text-stone-600 mt-0.5">
                      {activeInfoCenter.address_line}
                    </p>
                  </div>
                  {activeInfoCenter.needs[0] && (
                    <div className="rounded bg-stone-50 border border-stone-200 px-2 py-1.5 text-[11px]">
                      <span className="font-semibold text-red-700">
                        {activeInfoCenter.needs[0].urgency}:
                      </span>{' '}
                      {activeInfoCenter.needs[0].item_name} ({activeInfoCenter.needs[0].quantity_needed})
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenDrawer(activeInfoCenter)}
                      className="px-2.5 py-1 rounded bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800 cursor-pointer"
                    >
                      Abrir ficha
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestRoute(activeInfoCenter)}
                      className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
                    >
                      Trazar ruta
                    </button>
                  </div>
                </div>
              </InfoWindow>
            )}
            {activeInfoInfra && markerAnchor && (
              <InfoWindow
                anchor={markerAnchor}
                pixelOffset={[0, -4]}
                onCloseClick={handleCloseInfoWindow}
              >
                <div className="max-w-[260px] p-1 space-y-2 text-stone-900">
                  <div>
                    <div className="text-[11px] font-medium text-amber-800">
                      {activeInfoInfra.folio} · {INFRA_CATEGORY_LABELS[activeInfoInfra.category]}
                    </div>
                    <h4 className="text-sm font-bold text-stone-950 leading-snug mt-0.5">
                      {activeInfoInfra.title}
                    </h4>
                    <p className="text-[11px] text-stone-600 mt-0.5">
                      {activeInfoInfra.canton}, {activeInfoInfra.province} · {activeInfoInfra.status}
                    </p>
                  </div>
                  <p className="text-[11px] text-stone-700 line-clamp-2">{activeInfoInfra.description}</p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {onOpenInfraReport && (
                      <button
                        type="button"
                        onClick={() => onOpenInfraReport(activeInfoInfra)}
                        className="px-2.5 py-1 rounded bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800 cursor-pointer"
                      >
                        Abrir ficha completa
                      </button>
                    )}
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>

        {/* Hover preview tooltip */}
        {hoverPreview && (
          <div className="pointer-events-none absolute top-3 left-3 max-w-xs rounded-lg border border-[var(--border-strong)] bg-[var(--surface-panel)]/95 backdrop-blur px-3 py-2 shadow-md text-xs space-y-0.5">
            <p className="font-semibold text-[var(--ink-primary)] truncate">{hoverPreview.title}</p>
            <p className="text-[11px] text-[var(--ink-muted)] truncate">{hoverPreview.subtitle}</p>
            <p className="text-[11px] font-medium text-[var(--accent-ink)] truncate">{hoverPreview.urgency}</p>
          </div>
        )}

        {/* Legend & Route Telemetry Overlay */}
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="pointer-events-auto bg-[var(--surface-panel)]/95 backdrop-blur border border-[var(--border-hairline)] rounded-lg px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-700" aria-hidden="true" />
              <span>Crítico activo</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-700" aria-hidden="true" />
              <span>Activo</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-700" aria-hidden="true" />
              <span>Saturado</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-700" aria-hidden="true" />
              <span>Infraestructura ({infrastructureReports.length})</span>
            </span>
            <span className="text-[var(--ink-muted)]">·</span>
            <span className="text-[var(--ink-muted)]">Complementaria al ECU 911</span>
          </div>

          {(activeRouteMetrics || routeError || quotaExceeded) && (
            <div className="pointer-events-auto bg-white/95 backdrop-blur border border-stone-300 rounded-lg px-3.5 py-2.5 shadow-md text-xs space-y-1 max-w-sm">
              {activeRouteMetrics && routeTargetCenter && (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                      <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Ruta logística de entrega</span>
                    </div>
                    <div className="text-stone-700 mt-0.5">
                      {activeRouteMetrics.originLabel} → <strong>{routeTargetCenter.canton}</strong>
                    </div>
                    <div className="font-mono text-stone-950 font-semibold tabular-nums mt-0.5">
                      {activeRouteMetrics.distanceKm} km · ~{activeRouteMetrics.durationMinutes} min en vehículo
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClearRoute}
                    className="text-[11px] font-medium text-stone-500 hover:text-stone-900 underline cursor-pointer shrink-0"
                  >
                    Limpiar
                  </button>
                </div>
              )}
              {routeError && (
                <div className="flex items-center justify-between gap-2 text-amber-800">
                  <span>{routeError}</span>
                  <button
                    type="button"
                    onClick={onClearRoute}
                    className="underline font-medium cursor-pointer shrink-0"
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 px-1">
        <span className="inline-flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
          <span>Origen logístico seleccionado: <strong className="text-stone-800">{donorOrigin.label}</strong></span>
        </span>
        <span>Haz clic en cualquier pin o tarjeta para ver déficit y trazar ruta de entrega.</span>
      </div>
    </div>
  );
}
