import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import type { DonorOriginOption, PreviewCenter } from '../types/sitedeck';
import { centerPinPalette } from '../lib/osmFallback';
import { roadStaleNotice } from '../lib/situation';
import { Button } from './ui/admin';
import { INFRA_CATEGORY_LABELS, type InfrastructureReport } from './InfrastructureReportsPanel';

const OsmFallbackMap = lazy(() => import('./OsmFallbackMap'));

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
        if (currentZoom < 16) {
          map.setZoom(16);
        }
        return;
      }
    }

    if (centers.length === 1) {
      map.panTo({ lat: centers[0].latitude, lng: centers[0].longitude });
      map.setZoom(16);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    // Galápagos está a 1.000 km: solo se encuadra si no hay nada en el continente.
    const mainland = centers.filter((c) => c.longitude > -85);
    (mainland.length ? mainland : centers).forEach((c) => bounds.extend({ lat: c.latitude, lng: c.longitude }));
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
            strokeColor: '#0a4a9e',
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
  const [hoverPreview, setHoverPreview] = useState<{ title: string; subtitle: string } | null>(null);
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

  if (!mapsApiKey) {
    return (
      <Suspense fallback={<p role="status">Cargando el mapa…</p>}>
        <OsmFallbackMap
          centers={centers}
          infrastructureReports={infrastructureReports}
          selectedCenter={selectedCenter}
          donorOrigin={donorOrigin}
          routeTargetSlug={routeTargetSlug}
          onSelectCenter={onSelectCenter}
          onOpenDrawer={onOpenDrawer}
          onOpenInfraReport={onOpenInfraReport}
          onRequestRoute={onRequestRoute}
          onClearRoute={onClearRoute}
        />
      </Suspense>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="relative h-[60dvh] min-h-96 lg:h-[calc(100dvh-13rem)] w-full rounded-lg overflow-hidden bg-[var(--pub-sunken)]">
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
                  title={`Salida: ${donorOrigin.label}`}
                  zIndex={Z_INDEX_HOVER}
                >
                  <Pin
                    background="#0e1726"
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
              const palette = centerPinPalette(center);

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
                        subtitle: `${center.canton}, ${center.province}`,
                      })
                    }
                    onMouseLeave={() => setHoverPreview(null)}
                  >
                    <Pin
                      background={isSelected ? '#ffc91f' : palette.background}
                      borderColor={isSelected ? '#0e1726' : palette.borderColor}
                      glyphColor={isSelected ? '#0e1726' : palette.glyphColor}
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
                        subtitle: `${INFRA_CATEGORY_LABELS[report.category]} · ${report.canton}, ${report.province}`,
                      })
                    }
                    onMouseLeave={() => setHoverPreview(null)}
                  >
                    <Pin
                      background={report.urgency === 'critica' ? '#c4161c' : '#ffffff'}
                      borderColor={report.urgency === 'critica' ? '#ffffff' : '#7a4b00'}
                      glyphColor={report.urgency === 'critica' ? '#ffffff' : '#7a4b00'}
                      glyph="×"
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
                <div className="grid gap-2 max-w-64 text-[#0e1726]">
                  <h4 className="text-base font-bold">{activeInfoCenter.name}</h4>
                  <p>{activeInfoCenter.address_line}. {activeInfoCenter.canton}, {activeInfoCenter.province}</p>
                  {activeInfoCenter.needs[0] && <p>Necesita {activeInfoCenter.needs[0].item_name}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button compact onClick={() => onOpenDrawer(activeInfoCenter)}>Abrir ficha</Button>
                    <button type="button" className="pub-link text-[#0a4a9e]" onClick={() => onRequestRoute(activeInfoCenter)}>Ver ruta</button>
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
                <div className="grid gap-2 max-w-64 text-[#0e1726]">
                  <h4 className="text-base font-bold">{activeInfoInfra.title}</h4>
                  <p>{INFRA_CATEGORY_LABELS[activeInfoInfra.category]}. {activeInfoInfra.canton}, {activeInfoInfra.province}</p>
                  {roadStaleNotice(activeInfoInfra) && <p className="font-semibold text-amber-800">{roadStaleNotice(activeInfoInfra)}</p>}
                  {onOpenInfraReport && <div><Button compact onClick={() => onOpenInfraReport(activeInfoInfra)}>Abrir ficha</Button></div>}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>

        {hoverPreview && (
          <div className="pointer-events-none absolute top-3 left-3 max-w-xs rounded-lg border border-[var(--pub-line)] bg-[var(--pub-ground)] px-3 py-2">
            <p className="font-bold">{hoverPreview.title}</p>
            <p className="pub-hint">{hoverPreview.subtitle}</p>
          </div>
        )}
      </div>

      {activeRouteMetrics && routeTargetCenter && (
        <div className="adm-section__head" role="status">
          <p><strong>{activeRouteMetrics.distanceKm} km, unos {activeRouteMetrics.durationMinutes} minutos</strong> en vehículo, de {activeRouteMetrics.originLabel} a {routeTargetCenter.name}</p>
          <Button variant="quiet" compact onClick={onClearRoute}>Quitar ruta</Button>
        </div>
      )}
      {(routeError || quotaExceeded) && (
        <div className="adm-section__head" role="status">
          <p>{routeError || 'Google Maps llegó a su límite de hoy. Usa la lista.'}</p>
          {routeError && <Button variant="quiet" compact onClick={onClearRoute}>Cerrar</Button>}
        </div>
      )}
      <p className="pub-hint">Azul: centro. Rojo con «!»: centro donde falta algo muy urgente. Café con «S»: centro lleno. Con «×»: vía o daño. Amarillo: el que elegiste.</p>
    </div>
  );
}
