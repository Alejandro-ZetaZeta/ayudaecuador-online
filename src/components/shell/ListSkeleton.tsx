import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Barra de carga que ocupa el alto real de una línea del texto al que sustituye. */
export function SkeletonLine({ className = '', width = 'w-full' }: { className?: string; width?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex h-[1lh] min-h-4 items-center', className)}>
      <span className={cn('block h-[0.7em] max-w-full animate-pulse rounded bg-[var(--border-hairline)]', width)} />
    </span>
  );
}

/**
 * Espera de una lista: solo se dibujan las filas que faltan por llegar.
 * El título, los filtros y los botones de cada vista quedan fuera y no se mueven.
 */
export default function ListSkeleton({
  label,
  rows = 3,
  className = '',
  rowClassName = 'space-y-2 p-5',
  children,
}: {
  label: string;
  rows?: number;
  className?: string;
  rowClassName?: string;
  /** Forma de cada fila; por defecto: dato breve, título y dos líneas de texto. */
  children?: ReactNode;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden="true" className={rowClassName}>
          {children ?? (
            <>
              <SkeletonLine className="text-xs" width="w-32" />
              <SkeletonLine className="text-sm" width="w-3/5" />
              <div className="text-xs leading-relaxed">
                <SkeletonLine />
                <SkeletonLine width="w-4/5" />
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
