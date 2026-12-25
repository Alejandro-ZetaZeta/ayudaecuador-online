import { EXPOSED_SOURCE, EXPOSED_ZONES, NATIONAL_ALERT } from '../../data/sngrExposedZones';
import { OutLink } from '../../public/design/ui';
import { More } from '../ui/admin';

/** Lo que la Secretaría de Gestión de Riesgos dice de esta provincia: sirve para prepararse, no para saber dónde hay daños. */
export default function ExposedZones({ province }: { province: string }) {
  const cantons = Object.entries(EXPOSED_ZONES[province] ?? {});
  return (
    <section aria-labelledby="expuestas-title" className="pub-stack">
      <h2 id="expuestas-title" className="pub-h2">Zonas expuestas a El Niño en {province}</h2>
      <p className="pub-prose">
        Todo el país está en alerta {NATIONAL_ALERT.level} por El Niño desde el 29 de agosto de 2026.{' '}
        {cantons.length
          ? 'Estas son las parroquias bajas, a menos de 1.500 metros de altura, que la Secretaría de Gestión de Riesgos identificó como expuestas. No significa que haya una emergencia ahora.'
          : `${province} no está en la lista de zonas bajas expuestas de la Secretaría de Gestión de Riesgos. Eso no descarta un riesgo.`}
      </p>
      {cantons.length > 0 && (
        <More summary={`Ver los ${cantons.length} cantones y sus parroquias`}>
          <ul className="pub-stack">
            {cantons.map(([canton, parishes]) => <li key={canton}><strong>{canton}:</strong> {parishes.join(', ')}</li>)}
          </ul>
        </More>
      )}
      <p className="pub-item__meta">
        <OutLink href={EXPOSED_SOURCE}>Ver la lista oficial</OutLink>{' '}
        <OutLink href={NATIONAL_ALERT.url}>Ver la resolución {NATIONAL_ALERT.resolution}</OutLink>
      </p>
    </section>
  );
}
