import { Component, lazy, Suspense, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Map as MapIcon, Navigation } from 'lucide-react';
import type { Item, Point } from './data';
import { Button, ButtonLink } from './design/ui';

const PublicMap = lazy(() => import('./PublicMap'));
const PublicOsmMap = lazy(() => import('./PublicOsmMap'));

/** Sin clave, sin cuota o si Google falla, se usa OpenStreetMap. Si también falla, queda la lista. */
let source: 'google' | 'osm' | 'none' = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? 'google' : 'osm';
const listeners = new Set<() => void>();
const use = (next: typeof source) => {
  source = next;
  listeners.forEach((fn) => fn());
};
const googleFailed = () => { if (source === 'google') use('osm'); };
window.addEventListener('gmp-quota-exceeded', googleFailed);

/**
 * Ningún fallo del mapa (clave, red, código de Google) puede llevarse la página: pasa al
 * siguiente mapa, o a solo lista, y vuelve a dibujar. Debe envolver algo que siga montado, porque Google también falla al desmontarse.
 */
export class MapBoundary extends Component<{ children: ReactNode }, { failures: number; failed: boolean }> {
  state = { failures: 0, failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    use(source === 'google' ? 'osm' : 'none');
    if (this.state.failures < 3) this.setState((s) => ({ failures: s.failures + 1, failed: false }));
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const wide = window.matchMedia('(min-width: 1024px)');

function subscribe(fn: () => void) {
  listeners.add(fn);
  wide.addEventListener('change', fn);
  return () => {
    listeners.delete(fn);
    wide.removeEventListener('change', fn);
  };
}

/** 'side': mapa junto a la lista · 'tap': botón «Ver mapa» · 'none': solo lista. */
export type MapMode = 'side' | 'tap' | 'none';
export const useMapMode = (): MapMode =>
  useSyncExternalStore(subscribe, () => (source === 'none' ? 'none' : wide.matches ? 'side' : 'tap'));

interface MapPanelProps {
  mode: MapMode;
  items: Item[];
  /** Cuántos de los primeros puntos encuadrar (los más cercanos). */
  fit?: number;
  from: Point | null;
  selected?: string | null;
  onSelect: (id: string) => void;
  label: string;
}

export const MapPanel = (props: MapPanelProps) => <MapBoundary><Panel {...props} /></MapBoundary>;

/**
 * Cada mapa que se crea gasta cuota gratuita: en el teléfono espera un toque, y una vez creado
 * se esconde en vez de destruirse.
 */
function Panel({
  mode, items, from, fit, selected, onSelect, label,
}: MapPanelProps) {
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState(false);
  const points = useMemo(
    () => items.flatMap((i) => (i.point
      ? [{ id: i.id, title: i.title, stretch: i.stretch, kind: i.accepts ? 'center' as const : i.state?.tone === 'danger' ? 'closed' as const : 'trouble' as const, ...i.point }]
      : [])),
    [items]
  );
  const google = useSyncExternalStore(subscribe, () => source === 'google');
  if (mode === 'none') return null;
  const Canvas = google ? PublicMap : PublicOsmMap;
  const chosen = mode === 'tap' && items.find((i) => i.id === selected && i.point);
  const visible = mode === 'side' || open;
  return (
    <div className="pub-split__map pub-stack" hidden={mode === 'tap' && !points.length}>
      {mode === 'tap' && (
        <Button
          variant="quiet"
          wide
          icon={MapIcon}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setMade(true);
          }}
        >
          {open ? 'Ocultar mapa' : 'Ver mapa'}
        </Button>
      )}
      {(mode === 'side' || made) && (
        <div className="pub-map" role="region" aria-label={label} hidden={!visible}>
          <div className="pub-map__canvas">
            <Suspense fallback={null}>
              <Canvas points={points} from={from} fit={fit} selected={selected} onSelect={onSelect} onFail={googleFailed} wheelZoom={mode === 'side'} />
            </Suspense>
          </div>
          {!points.length && <p className="pub-map__note">Estos datos no tienen un punto exacto. Míralos en la lista.</p>}
          {chosen && (
            <div className="pub-map__card" role="status">
              <p className="pub-item__title">{chosen.title}</p>
              {chosen.state && <p className={`pub-state pub-state--${chosen.state.tone}`}>{chosen.state.label}</p>}
              <p className="pub-item__meta">{chosen.sub}</p>
              {chosen.action && (
                <div>
                  <ButtonLink variant="quiet" compact icon={Navigation} href={chosen.action.href} target="_blank" rel="noreferrer">
                    {chosen.action.label}
                  </ButtonLink>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
