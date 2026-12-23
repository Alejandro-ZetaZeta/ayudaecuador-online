import { Component, Suspense, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Notice, Skeleton } from '../ui/admin';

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
      <Notice tone="danger" title="No pudimos abrir esta sección" live="alert">
        <p>Revisa tu conexión y vuelve a cargar.</p>
        <div><Button variant="quiet" icon={RefreshCw} onClick={() => window.location.reload()}>Volver a cargar</Button></div>
      </Notice>
    );
  }
}

/** Usar con `key` por sección: así un fallo no se arrastra a la siguiente. */
export default function ViewBoundary({ children }: { children: ReactNode }) {
  return (
    <LoadErrorBoundary>
      <Suspense fallback={<Skeleton />}>{children}</Suspense>
    </LoadErrorBoundary>
  );
}
