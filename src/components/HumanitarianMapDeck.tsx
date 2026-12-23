import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  AdvancedMarkerProps,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import type { PreviewCenter } from '../types/sitedeck';
import { centerPinPalette } from '../lib/osmFallback';
import { directionsUrl, roadStaleNotice } from '../lib/situation';
import { Button, OutLink } from './ui/admin';
import { INFRA_CATEGORY_LABELS, type InfrastructureReport } from './InfrastructureReportsPanel';

const OsmFallbackMap = lazy(() => import('./OsmFallbackMap'));

type AdvancedMarkerInstance = google.maps.marker.AdvancedMarkerElement;

interface HumanitarianMapDeckProps {
  centers: PreviewCenter[];
  infrastructureReports?: InfrastructureReport[];
  selectedCenter: PreviewCenter | null;
  hoveredSlug: string | null;
  quotaExceeded: boolean;
  onSelectCenter: (center: PreviewCenter) => void;
  onOpenDrawer: (center: PreviewCenter) => void;
  onOpenInfraReport?: (report: InfrastructureReport) => void;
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
}: {
  centers: PreviewCenter[];
  selectedSlug: string | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || centers.length === 0) return;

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
  }, [map, centers, selectedSlug]);

  return null;
}

const Z_INDEX_SELECTED = 1000;
const Z_INDEX_HOVER = 999;

export default function HumanitarianMapDeck({
  centers,
  infrastructureReports = [],
  selectedCenter,
  hoveredSlug,
  quotaExceeded,
  onSelectCenter,
  onOpenDrawer,
  onOpenInfraReport,
}: HumanitarianMapDeckProps) {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [markerAnchor, setMarkerAnchor] = useState<AdvancedMarkerInstance | null>(null);
  const [infoSlug, setInfoSlug] = useState<string | null>(null);
  const [infoInfraId, setInfoInfraId] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ title: string; subtitle: string } | null>(null);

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

  if (!mapsApiKey) {
    return (
      <Suspense fallback={<p role="status">Cargando el mapa…</p>}>
        <OsmFallbackMap
          centers={centers}
          infrastructureReports={infrastructureReports}
          selectedCenter={selectedCenter}
          onSelectCenter={onSelectCenter}
          onOpenDrawer={onOpenDrawer}
          onOpenInfraReport={onOpenInfraReport}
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
          libraries={['marker']}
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
            />

            {sortedCenters.map(({ center, baseZ }) => {
              const isSelected = selectedCenter?.slug === center.slug;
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
                    <OutLink href={directionsUrl(activeInfoCenter.latitude, activeInfoCenter.longitude)}>Cómo llegar</OutLink>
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

      {quotaExceeded && <p role="status">Google Maps llegó a su límite de hoy. Usa la lista.</p>}
      <p className="pub-hint">Azul: centro. Rojo con «!»: centro donde falta algo muy urgente. Café con «S»: centro lleno. Con «×»: vía o daño. Amarillo: el que elegiste.</p>
    </div>
  );
}
