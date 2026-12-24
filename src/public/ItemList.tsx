import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, CircleSlash, Navigation, TriangleAlert } from 'lucide-react';
import { distanceKm, formatAge, formatKm, formatWhen, isOld, type Item, type Point } from './data';
import { helpWords } from '../types/centerHelp';
import { Button, ButtonLink, OutLink } from './design/ui';

function Detail({ item: i }: { item: Item }) {
  return (
    <div className="pub-item__detail">
      {i.text && <p>{i.text}</p>}
      {i.facts.map(([label, value]) => <p key={label}><strong>{label}:</strong> {value}</p>)}
      {i.at && (
        <p className="pub-item__meta">
          Dato de {formatAge(i.at)} ({formatWhen(i.at).toLowerCase()}).{isOld(i) && ' Puede haber cambiado.'}
        </p>
      )}
      <div className="pub-item__actions">
        {i.action && (
          <ButtonLink variant="quiet" compact icon={Navigation} href={i.action.href} target="_blank" rel="noreferrer">
            {i.action.label}<span className="pub-sr">: {i.title}, {i.sub}</span>
          </ButtonLink>
        )}
        {i.source && <OutLink href={i.source} about={i.title}>Ver la fuente</OutLink>}
      </div>
    </div>
  );
}

function Summary({ item: i, from, chevron }: { item: Item; from: Point | null; chevron?: ReactNode }) {
  const Icon = i.state?.tone === 'danger' ? CircleSlash : TriangleAlert;
  return (
    <>
      <span className="pub-item__text">
        <span className="pub-item__title">{i.title}</span>
        {i.state && (
          <span className={`pub-state pub-state--${i.state.tone}`}>
            <Icon size={20} strokeWidth={2.5} aria-hidden="true" /> {i.state.label}
          </span>
        )}
        {i.gives && <span className="pub-item__gives">{helpWords(i.gives)}</span>}
        <span className="pub-item__meta">{i.sub}</span>
      </span>
      {from && i.point && <span className="pub-item__aside">{formatKm(distanceKm(from, i.point))}</span>}
      {chevron}
    </>
  );
}

/**
 * Lista única de la app. Con `onSelect` cada fila se abre al tocarla y se sincroniza con el mapa;
 * sin él, las filas van abiertas (para listas cortas como Donar).
 */
export function ItemList({
  items, from = null, page, selected, onSelect, follow,
}: {
  items: Item[];
  from?: Point | null;
  page: number;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Llevar la vista a la fila elegida (cuando el mapa está al lado). */
  follow?: boolean;
}) {
  const [limit, setLimit] = useState(page);
  const at = selected ? items.findIndex((i) => i.id === selected) : -1;
  const shown = items.slice(0, Math.max(limit, at + 1));

  // Al elegir un punto del mapa, su fila aparece aunque estuviera más abajo.
  useEffect(() => {
    if (selected && follow) document.getElementById(`item-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [selected, follow]);

  return (
    <>
      <ul className="pub-list">
        {shown.map((i) => {
          const open = !onSelect || i.id === selected;
          return (
            <li className={`pub-item${i.id === selected ? ' pub-item--on' : ''}`} key={i.id} id={`item-${i.id}`}>
              {onSelect ? (
                <h3 className="pub-item__h">
                  <button type="button" className="pub-item__head" aria-expanded={open} onClick={() => onSelect(open ? null : i.id)}>
                    <Summary item={i} from={from} chevron={<ChevronDown className="pub-item__chevron" size={24} aria-hidden="true" />} />
                  </button>
                </h3>
              ) : (
                <h3 className="pub-item__h pub-item__head"><Summary item={i} from={from} /></h3>
              )}
              {open && <Detail item={i} />}
            </li>
          );
        })}
      </ul>
      {shown.length < items.length && (
        <div>
          <Button variant="quiet" onClick={() => setLimit(shown.length + (items.length - shown.length <= page * 2 ? items.length : page * 2))}>
            Ver más ({items.length - shown.length})
          </Button>
        </div>
      )}
    </>
  );
}
