import { useState, type ReactNode } from 'react';
import { ChevronDown, ExternalLink, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { FeedStatus } from '../../hooks/useSituation';
import {
  directionsUrl,
  formatUpdatedAt,
  isOpenNow,
  latestUpdate,
  type SituationAlert,
  type SituationRoad,
} from '../../lib/situation';
import type { EmergencyAlertLevel, PreviewCenter } from '../../types/sitedeck';

const LEVEL_LABEL: Record<EmergencyAlertLevel, string> = {
  roja: 'Alerta roja',
  naranja: 'Alerta naranja',
  amarilla: 'Alerta amarilla',
  blanca: 'Alerta blanca',
  informativa: 'Informativa',
};

const TONE = {
  red: 'bg-[var(--alert-red-soft)] text-[var(--alert-red)]',
  orange: 'bg-[var(--alert-orange-soft)] text-[var(--alert-orange)]',
  neutral: 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
};

function levelTone(level: EmergencyAlertLevel): string {
  if (level === 'roja') return TONE.red;
  if (level === 'naranja' || level === 'amarilla') return TONE.orange;
  return TONE.neutral;
}

function Tag({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{children}</span>;
}

/** Cuántos registros se ven antes de «Mostrar todas» en la vista de todo el país. */
const NATIONAL_PREVIEW = 3;

function SourceLine({
  label,
  url,
  linkText,
  updatedAt,
}: {
  label: string | null;
  url: string | null;
  /** Solo cuando se conoce quién publicó el enlace; si no, el enlace dice «Ver fuente». */
  linkText?: string | null;
  updatedAt: string;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-[var(--ink-muted)]">
      <time dateTime={updatedAt}>{formatUpdatedAt(updatedAt)}</time>
      {label && (
        <>
          <span aria-hidden="true">·</span>
          <span>{label}</span>
        </>
      )}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-8 items-center gap-1 font-medium text-[var(--accent-ink)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-current"
        >
          {linkText ?? 'Ver fuente'}
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">(abre en otra pestaña)</span>
        </a>
      )}
    </p>
  );
}

function FeedSection<T extends { id: string; updatedAt: string }>({
  id,
  title,
  status,
  items,
  province,
  emptyText,
  onRetry,
  action,
  renderItem,
}: {
  id: string;
  title: string;
  status: FeedStatus;
  items: T[];
  province: string;
  emptyText: string;
  onRetry: () => void;
  action?: ReactNode;
  renderItem: (item: T) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = !province && items.length > NATIONAL_PREVIEW;
  const visible = collapsible && !expanded ? items.slice(0, NATIONAL_PREVIEW) : items;
  const latest = latestUpdate(items);
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[var(--border-strong)] pb-3">
        <h3 id={`${id}-title`} className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
          {title}
          {items.length > 0 && (
            <span className="ml-2 font-medium tabular-nums text-[var(--ink-muted)]">{items.length}</span>
          )}
        </h3>
        {latest && (
          <p className="text-[0.8125rem] text-[var(--ink-muted)]">Último dato: {formatUpdatedAt(latest)}</p>
        )}
      </div>

      {status === 'error' && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm text-[var(--ink-secondary)]">
          <p>
            {items.length > 0
              ? 'No pudimos actualizar. Ves los últimos datos cargados.'
              : 'No pudimos cargar esta información. Revisa tu conexión.'}
          </p>
          <Button variant="outline" className="h-10 cursor-pointer px-3" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            Reintentar
          </Button>
        </div>
      )}

      {status === 'loading' && items.length === 0 && (
        <div role="status" className="space-y-3 py-4">
          <span className="sr-only">Cargando {title.toLowerCase()}</span>
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-16 animate-pulse rounded-lg bg-[var(--surface-subtle)]" />
          ))}
        </div>
      )}

      {status === 'ready' && items.length === 0 && (
        <p className="py-5 text-sm leading-relaxed text-[var(--ink-secondary)]">{emptyText}</p>
      )}

      {items.length > 0 && (
        <ul id={`${id}-lista`} className="divide-y divide-[var(--border-hairline)]">
          {visible.map((item) => (
            <li key={item.id} className="space-y-1.5 py-4">
              {renderItem(item)}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3">
        {collapsible && (
          <Button
            variant="outline"
            className="h-11 cursor-pointer px-4"
            aria-expanded={expanded}
            aria-controls={`${id}-lista`}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? 'Mostrar menos' : `Mostrar todas (${items.length})`}
            <ChevronDown className={expanded ? 'rotate-180' : ''} aria-hidden="true" />
          </Button>
        )}
        {action}
      </div>
    </section>
  );
}

interface FeedProps<T> {
  items: T[];
  status: FeedStatus;
  province: string;
  onRetry: () => void;
  action?: ReactNode;
}

export function AlertList({ items, status, province, onRetry, action }: FeedProps<SituationAlert>) {
  return (
    <FeedSection
      id="alertas"
      title="Alertas activas"
      status={status}
      items={items}
      province={province}
      onRetry={onRetry}
      action={action}
      emptyText={`No hay alertas registradas aquí para ${province || 'Ecuador'}. Eso no descarta un riesgo: sigue las indicaciones de las autoridades.`}
      renderItem={(alert) => (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone={levelTone(alert.level)}>{LEVEL_LABEL[alert.level]}</Tag>
            {!alert.verified && <span className="text-[0.8125rem] text-[var(--ink-muted)]">En monitoreo</span>}
          </div>
          <h4 className="text-base font-semibold leading-snug text-[var(--ink-primary)]">{alert.title}</h4>
          {alert.summary && (
            <p className="max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">{alert.summary}</p>
          )}
          <SourceLine
            label={alert.sourceUrl ? null : (alert.sourceLabel ?? alert.issuer)}
            linkText={alert.sourceLabel}
            url={alert.sourceUrl}
            updatedAt={alert.updatedAt}
          />
        </>
      )}
    />
  );
}

export function RoadList({ items, status, province, onRetry, action }: FeedProps<SituationRoad>) {
  return (
    <FeedSection
      id="vias"
      title="Vías y puentes afectados"
      status={status}
      items={items}
      province={province}
      onRetry={onRetry}
      action={action}
      emptyText={`No hay cierres registrados aquí para ${province || 'Ecuador'}. Confirma el estado de la vía antes de viajar.`}
      renderItem={(road) => (
        <>
          <h4 className="text-base font-semibold leading-snug text-[var(--ink-primary)]">{road.title}</h4>
          <p className="max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">{road.detail}</p>
          {road.alternateRoute && (
            <p className="flex max-w-prose items-start gap-2 text-sm leading-relaxed text-[var(--ink-primary)]">
              <Navigation className="mt-1 size-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span>
                <strong className="font-semibold">Ruta alterna:</strong> {road.alternateRoute}
              </span>
            </p>
          )}
          {!province && <p className="text-[0.8125rem] text-[var(--ink-muted)]">{road.province}</p>}
          <SourceLine label={road.sourceLabel} url={road.sourceUrl} updatedAt={road.updatedAt} />
        </>
      )}
    />
  );
}

export interface ListedPoint {
  center: PreviewCenter;
  distanceKm: number | null;
}

export function PointList({ points, onOpen }: { points: ListedPoint[]; onOpen: (slug: string) => void }) {
  return (
    <ul className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
      {points.map(({ center, distanceKm }) => {
        const open = isOpenNow(center.operating_hours);
        return (
          <li
            key={center.slug}
            className="flex flex-col gap-3 border-b border-[var(--border-hairline)] py-5"
          >
            <div className="flex-1 space-y-1.5">
              <h4 className="text-base font-semibold leading-snug text-[var(--ink-primary)]">{center.name}</h4>
              <p className="flex items-start gap-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                <MapPin className="mt-1 size-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                <span>
                  {center.canton}, {center.address_line}
                </span>
              </p>
              <p className="text-[0.8125rem] text-[var(--ink-muted)]">
                {open !== null && (
                  <span className={open ? 'font-semibold text-[var(--accent-ink)]' : 'font-semibold text-[var(--ink-secondary)]'}>
                    {open ? 'En horario de atención' : 'Fuera de horario'}
                    {' · '}
                  </span>
                )}
                {center.operating_hours}
                {distanceKm !== null && ` · a ${distanceKm < 10 ? distanceKm.toFixed(1).replace('.', ',') : Math.round(distanceKm)} km en línea recta`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={directionsUrl(center.latitude, center.longitude)}
                target="_blank"
                rel="noreferrer"
                aria-label={`Cómo llegar a ${center.name} (abre Google Maps)`}
                className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-3')}
              >
                <Navigation aria-hidden="true" />
                Cómo llegar
              </a>
              <Button
                variant="ghost"
                className="h-10 cursor-pointer px-3"
                aria-label={`Ver ficha de ${center.name}`}
                onClick={() => onOpen(center.slug)}
              >
                Ver ficha
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
