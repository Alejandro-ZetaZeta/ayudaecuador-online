import { Component, Suspense, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ListSkeleton from './ListSkeleton';

/**
 * Cada sección se descarga al abrirla. Si la descarga falla (sin señal, o la pestaña quedó abierta
 * mientras se publicaba otra versión), explica qué pasó en vez de dejar la pantalla en blanco.
 */
class LoadErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="surface-panel space-y-3 p-6">
        <p className="text-base font-semibold text-[var(--ink-primary)]">No pudimos abrir esta sección</p>
        <p className="max-w-prose text-sm leading-relaxed text-[var(--ink-secondary)]">
          Revisa tu conexión y vuelve a cargar. La portada y el botón del 911 siguen disponibles.
        </p>
        <Button variant="outline" className="h-11 cursor-pointer px-4" onClick={() => window.location.reload()}>
          <RefreshCw aria-hidden="true" />
          Volver a cargar
        </Button>
      </div>
    );
  }
}

/** Usar con `key` por sección: así un fallo no se arrastra a la siguiente. */
export default function ViewBoundary({ children }: { children: ReactNode }) {
  return (
    <LoadErrorBoundary>
      <Suspense fallback={<ListSkeleton label="Abriendo sección" />}>{children}</Suspense>
    </LoadErrorBoundary>
  );
}
