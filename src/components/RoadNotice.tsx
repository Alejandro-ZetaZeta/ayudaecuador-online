import { isActiveRoad, roadStaleNotice } from '../lib/situation';
import type { InfrastructureReport } from './InfrastructureReportsPanel';
import { Notice } from './ui/admin';

/** Lo que sabemos de las vías de la provincia, para mirar antes de salir hacia un centro. */
export default function RoadNotice({ province, reports }: { province: string; reports: InfrastructureReport[] }) {
  const roads = reports.filter((r) => r.province === province && isActiveRoad(r));
  if (roads.length === 0) {
    return (
      <p className="pub-hint">
        No tenemos cierres registrados en {province}, pero puede haberlos. <a className="pub-link" href="#danos">Ver todas las vías</a>
      </p>
    );
  }
  return (
    <Notice tone="warn" title={`Antes de salir: vías con problemas en ${province}`}>
      <ul className="grid gap-1">
        {roads.map((r) => {
          const stale = roadStaleNotice(r);
          return <li key={r.id}>{r.title}{stale && <span className="pub-hint"> · {stale}</span>}</li>;
        })}
      </ul>
      <a className="pub-link" href="#danos">Ver detalles y rutas alternas</a>
    </Notice>
  );
}
