import { ArrowRight, Camera, ChartColumn, LifeBuoy, Map as MapIcon, MapPin, Package, WifiOff, type LucideIcon } from 'lucide-react';
import { useMapMode } from '../MapPanel';
import { useRelay } from '../relay';
import HomeMore from './HomeMore';

function Sign({ to, icon: Icon, name, sub }: { to: string; icon: LucideIcon; name: string; sub: string }) {
  const big = to === 'ayuda';
  return (
    <a className={`pub-sign pub-sign--${to}`} href={`#${to}`}>
      <Icon size={big ? 52 : 36} strokeWidth={2} aria-hidden="true" />
      <span>
        <span className="pub-sign__name">{name}</span>
        <span className="pub-sign__sub">{sub}</span>
      </span>
      <ArrowRight className="pub-sign__go" size={big ? 36 : 28} strokeWidth={2.75} aria-hidden="true" />
    </a>
  );
}

function Entry({ to, icon: Icon, name, sub }: { to: string; icon: LucideIcon; name: string; sub: string }) {
  return (
    <a className="pub-entry" href={`#${to}`}>
      <Icon size={28} strokeWidth={2} aria-hidden="true" />
      <span>
        <span className="pub-entry__name">{name}</span>
        <span className="pub-entry__sub">{sub}</span>
      </span>
      <ArrowRight className="pub-sign__go" size={24} strokeWidth={2.5} aria-hidden="true" />
    </a>
  );
}

export default function Home() {
  const hasMap = useMapMode() !== 'none';
  const { serverKey } = useRelay();
  return (
    <>
      <div className="pub-home">
        <div className="pub-home__ask">
          <h1 className="pub-home__title" tabIndex={-1}>¿Qué necesitas?</h1>
          <p className="pub-home__lead">Por las inundaciones en Ecuador. Gratis y sin registro.</p>
        </div>
        <nav className="pub-signs" aria-label="Qué quieres hacer">
          <Sign to="ayuda" icon={LifeBuoy} name="Necesito ayuda" sub="Agua, comida, medicinas o techo" />
          <Sign to="donar" icon={Package} name="Quiero donar" sub="Dónde y qué llevar" />
          <Sign to="reportar" icon={Camera} name="Reportar" sub="Una vía, una inundación, un daño" />
        </nav>
        <div className="pub-entries">
          <Entry to="donde-hay-ayuda" icon={MapPin} name="Dónde hay ayuda" sub="Lugares con agua, comida, salud o techo" />
          <Entry to="mapa" icon={MapIcon} name={hasMap ? 'Ver el mapa de la emergencia' : 'Ver la lista de la emergencia'} sub="Vías cerradas, albergues, alertas y centros" />
          <Entry to="panel" icon={ChartColumn} name="Panel de información" sub="Revisa los datos, sus fuentes y lo que se ha verificado" />
          {serverKey && <Entry to="relevo" icon={WifiOff} name="Pedir ayuda sin señal" sub="Otra persona puede llevar tu pedido en su teléfono" />}
        </div>
      </div>
      <HomeMore />
    </>
  );
}
