import { useMemo, useState } from 'react';
import { ArrowRight, HandHeart, LocateFixed, Megaphone, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSituation } from '../../hooks/useSituation';
import { filterByProvince } from '../../lib/situation';
import { ECUADOR_PROVINCES, type EmergencyAlertLevel, type PreviewCenter } from '../../types/sitedeck';
import EcuadorMap from './EcuadorMap';
import { AlertList, PointList, RoadList, type ListedPoint } from './SituationLists';

interface CitizenHomeProps {
  centers: PreviewCenter[];
  province: string;
  onProvinceChange: (province: string) => void;
  onDonate: () => void;
  onReport: () => void;
  onVolunteer: () => void;
  onOpenCenters: () => void;
  onOpenInfra: (tab: 'roads' | 'news') => void;
  onFocusCenter: (slug: string) => void;
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

const POINTS_PREVIEW = 6;
const LEVEL_ORDER: EmergencyAlertLevel[] = ['roja', 'naranja', 'amarilla', 'blanca', 'informativa'];

function distanceKm(a: Coordinates, b: Coordinates): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export default function CitizenHome({
  centers,
  province,
  onProvinceChange,
  onDonate,
  onReport,
  onVolunteer,
  onOpenCenters,
  onOpenInfra,
  onFocusCenter,
}: CitizenHomeProps) {
  const { alerts, roads, reload } = useSituation();
  const [position, setPosition] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');

  const openCenters = useMemo(
    () => centers.filter((center) => center.operational_status !== 'cerrado_temporal'),
    [centers]
  );
  const visibleAlerts = filterByProvince(alerts.items, province);
  const visibleRoads = filterByProvince(roads.items, province);

  const listed = useMemo<ListedPoint[]>(() => {
    const inScope = province ? openCenters.filter((center) => center.province === province) : openCenters;
    if (!position) return inScope.map((center) => ({ center, distanceKm: null }));
    return inScope
      .map((center) => ({ center, distanceKm: distanceKm(position, center) }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [openCenters, province, position]);

  const alertLevels = useMemo(() => {
    const levels = new Map<string, EmergencyAlertLevel>();
    for (const alert of alerts.items) {
      for (const name of alert.provinces) {
        const current = levels.get(name);
        if (!current || LEVEL_ORDER.indexOf(alert.level) < LEVEL_ORDER.indexOf(current)) {
          levels.set(name, alert.level);
        }
      }
    }
    return levels;
  }, [alerts.items]);

  const mapPoints = useMemo(
    () => openCenters.map((c) => ({ id: c.slug, label: c.name, latitude: c.latitude, longitude: c.longitude })),
    [openCenters]
  );
  const mapRoads = useMemo(
    () => roads.items.map((r) => ({ id: r.id, label: r.title, latitude: r.latitude, longitude: r.longitude })),
    [roads.items]
  );

  const centersByProvince = useMemo(() => {
    const counts = new Map<string, number>();
    for (const center of openCenters) counts.set(center.province, (counts.get(center.province) ?? 0) + 1);
    return counts;
  }, [openCenters]);

  const selectProvince = (next: string) => {
    setPosition(null);
    setLocationError('');
    onProvinceChange(next);
  };

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setLocationError('Este navegador no comparte la ubicación. Elige tu provincia en la lista.');
      return;
    }
    setLocating(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setPosition({ latitude: coords.latitude, longitude: coords.longitude });
        onProvinceChange('');
        window.requestAnimationFrame(() => document.getElementById('puntos')?.scrollIntoView({ block: 'start' }));
      },
      () => {
        setLocating(false);
        setLocationError('No pudimos obtener tu ubicación. Elige tu provincia en la lista.');
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  };

  const place = province || 'Ecuador';
  const counts = [
    { href: '#alertas', id: 'alertas', value: alerts.status === 'loading' || (alerts.status === 'error' && alerts.items.length === 0) ? null : visibleAlerts.length, one: 'alerta activa', many: 'alertas activas' },
    { href: '#vias', id: 'vias', value: roads.status === 'loading' || (roads.status === 'error' && roads.items.length === 0) ? null : visibleRoads.length, one: 'vía afectada', many: 'vías afectadas' },
    { href: '#puntos', id: 'puntos', value: listed.length, one: 'punto de donación', many: 'puntos de donación' },
  ];
  const showPoints = Boolean(province || position);

  return (
    <div className="space-y-12 sm:space-y-14">
      <section
        aria-labelledby="home-title"
        className="grid items-start gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]"
      >
        <div className="space-y-7">
          <div className="space-y-3">
            <h2
              id="home-title"
              className="max-w-[18ch] text-[clamp(1.875rem,1.4rem+1.9vw,2.75rem)] font-bold leading-[1.1] tracking-[-0.025em] text-[var(--ink-primary)]"
            >
              Qué pasa en tu provincia y cómo ayudar
            </h2>
            <p className="max-w-[52ch] text-pretty text-base leading-relaxed text-[var(--ink-secondary)]">
              Alertas, vías afectadas y puntos de donación con su fuente. Si hay vidas en riesgo, llama al 911.
            </p>
          </div>

          <div className="max-w-xl space-y-2">
            <label htmlFor="home-province" className="block text-sm font-semibold text-[var(--ink-primary)]">
              Provincia
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="home-province"
                value={province}
                onChange={(event) => selectProvince(event.target.value)}
                className="nb-input min-h-12 w-full min-w-0 flex-1 px-3 text-base"
              >
                <option value="">Todo Ecuador</option>
                {ECUADOR_PROVINCES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                className="h-12 cursor-pointer px-4"
                aria-describedby="home-location-note"
                disabled={locating}
                onClick={locate}
              >
                <LocateFixed aria-hidden="true" />
                {locating ? 'Buscando…' : 'Puntos cerca de mí'}
              </Button>
            </div>
            <p id="home-location-note" role="status" className="text-[0.8125rem] text-[var(--ink-muted)]">
              {locationError || 'Tu ubicación se usa solo en este dispositivo.'}
            </p>
          </div>

          <ul className="grid max-w-xl grid-cols-3 border-y border-[var(--border-hairline)]" aria-label={`Resumen de ${place}`}>
            {counts.map((item, index) => (
              <li key={item.id} className={index > 0 ? 'border-l border-[var(--border-hairline)]' : ''}>
                <a
                  href={item.href}
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(item.id)?.scrollIntoView({ block: 'start' });
                  }}
                  className={`group block py-4 pr-2 ${index > 0 ? 'pl-3 sm:pl-5' : ''}`}
                >
                  <span className="block text-3xl font-bold tabular-nums tracking-tight text-[var(--ink-primary)]">
                    {item.value ?? '–'}
                  </span>
                  <span className="text-[0.8125rem] leading-tight text-[var(--ink-secondary)] group-hover:underline sm:text-sm">
                    {item.value === null ? `${item.many}: sin datos` : plural(item.value, item.one, item.many)}
                  </span>
                </a>
              </li>
            ))}
          </ul>

          <div className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-3">
            <Button className="col-span-2 h-12 cursor-pointer px-4 sm:col-span-1" onClick={onDonate}>
              <HandHeart aria-hidden="true" />
              Donar insumos
            </Button>
            <Button variant="outline" className="h-12 cursor-pointer px-4" onClick={onReport}>
              <Megaphone aria-hidden="true" />
              Reportar
            </Button>
            <Button variant="outline" className="h-12 cursor-pointer px-4" onClick={onVolunteer}>
              <Users aria-hidden="true" />
              Ser voluntario
            </Button>
          </div>
        </div>

        <div className="relative">
          <EcuadorMap
            points={mapPoints}
            roads={mapRoads}
            alertLevels={alertLevels}
            selectedProvince={province}
            onSelectProvince={selectProvince}
            summary={`Mapa de Ecuador con ${mapPoints.length} puntos de donación y ${mapRoads.length} vías o puentes afectados. Usa la lista de provincias para filtrar.`}
            className="mx-auto max-w-[36rem]"
          />
          {province && (
            <Button
              variant="secondary"
              className="absolute right-0 top-0 h-10 cursor-pointer px-3"
              onClick={() => selectProvince('')}
            >
              {province}
              <X aria-hidden="true" />
              <span className="sr-only">Quitar filtro de provincia</span>
            </Button>
          )}
        </div>
      </section>

      <div className="grid gap-x-12 gap-y-12 xl:grid-cols-2">
        <AlertList
          items={visibleAlerts}
          status={alerts.status}
          province={province}
          onRetry={reload}
          action={
            <Button variant="link" className="h-10 cursor-pointer px-0" onClick={() => onOpenInfra('news')}>
              Ver alertas y noticias
              <ArrowRight aria-hidden="true" />
            </Button>
          }
        />
        <RoadList
          items={visibleRoads}
          status={roads.status}
          province={province}
          onRetry={reload}
          action={
            <Button variant="link" className="h-10 cursor-pointer px-0" onClick={() => onOpenInfra('roads')}>
              Ver o reportar vías
              <ArrowRight aria-hidden="true" />
            </Button>
          }
        />
      </div>

      <section id="puntos" aria-labelledby="puntos-title" className="scroll-mt-20">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[var(--border-strong)] pb-3">
          <h3 id="puntos-title" className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {position ? 'Puntos de donación más cercanos' : province ? `Puntos de donación en ${province}` : 'Puntos de donación por provincia'}
          </h3>
          <Button variant="link" className="h-8 cursor-pointer px-0" onClick={onOpenCenters}>
            Ver directorio completo
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>

        {showPoints ? (
          listed.length > 0 ? (
            <>
              <PointList points={listed.slice(0, POINTS_PREVIEW)} onOpen={onFocusCenter} />
              {listed.length > POINTS_PREVIEW && !position && (
                <Button variant="outline" className="mt-5 h-11 cursor-pointer px-4" onClick={onOpenCenters}>
                  Ver los {listed.length} puntos de {province}
                </Button>
              )}
            </>
          ) : (
            <p className="py-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              Todavía no hay puntos registrados en {province}. Prueba con una provincia vecina o usa «Puntos cerca de mí».
            </p>
          )
        ) : (
          <ul className="grid grid-cols-2 gap-x-6 sm:gap-x-8 md:grid-cols-3 xl:grid-cols-4">
            {ECUADOR_PROVINCES.map((name) => (
              <li key={name} className="border-b border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => {
                    selectProvince(name);
                    document.getElementById('puntos')?.scrollIntoView({ block: 'start' });
                  }}
                  className="flex h-full min-h-12 w-full cursor-pointer items-center justify-between gap-3 text-left text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--accent-ink)] hover:underline"
                >
                  {name}
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {centersByProvince.get(name) ?? 0}
                    <span className="sr-only"> puntos</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
