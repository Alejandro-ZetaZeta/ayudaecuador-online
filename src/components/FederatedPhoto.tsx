import { useState } from 'react';
import { collectFederatedMedia, type FederatedMediaRef } from '../lib/federatedMedia';
import { useDataSaver } from '../hooks/useDataSaver';

interface FederatedPhotoProps {
  media?: FederatedMediaRef[] | null;
  photos?: FederatedMediaRef[] | null;
  alt: string;
  forceLoad?: boolean;
}

function FallbackSvg({ label }: { label: string }) {
  return (
    <svg
      viewBox="0 0 320 180"
      role="img"
      aria-label={label}
      className="h-full w-full bg-[var(--surface-subtle)] text-[var(--ink-muted)]"
    >
      <rect x="0" y="0" width="320" height="180" fill="currentColor" opacity="0.08" />
      <rect x="28" y="28" width="264" height="124" rx="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="108" cy="78" r="14" fill="currentColor" opacity="0.45" />
      <path d="M52 132 L128 86 L176 118 L214 92 L268 132 Z" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

export default function FederatedPhoto({ media, photos, alt, forceLoad = false }: FederatedPhotoProps) {
  const refs = collectFederatedMedia({ media, photos });
  const first = refs[0];
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState(false);
  const saveData = useDataSaver();
  const shouldLoad = Boolean(first) && !failed && (forceLoad || requested || !saveData);

  if (!first) return null;

  return (
    <figure className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
      <div className="relative aspect-[16/9] max-h-36 w-full">
        {shouldLoad ? (
          <img
            src={first.thumb_url || first.url}
            alt={first.caption || alt}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => setFailed(true)}
          />
        ) : failed ? (
          <FallbackSvg label="La foto federada no pudo cargarse" />
        ) : (
          <button
            type="button"
            onClick={() => setRequested(true)}
            className="flex h-full w-full flex-col items-center justify-center gap-1 px-3 text-center text-xs text-[var(--ink-secondary)] cursor-pointer"
          >
            <FallbackSvg label="Foto disponible bajo demanda" />
            <span className="absolute inset-x-0 bottom-2 font-medium">Cargar foto</span>
          </button>
        )}
      </div>
      {(first.caption || first.source) && (
        <figcaption className="px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
          {first.caption}
          {first.caption && first.source ? ' · ' : ''}
          {first.source}
        </figcaption>
      )}
    </figure>
  );
}
