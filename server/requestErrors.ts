import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';

/**
 * Express 4 no espera a los manejadores `async`: si uno falla, el error queda suelto y Node cierra el
 * proceso. Aquí todos, de cualquier router, pasan su error al manejador final. Se llama una vez, al arrancar.
 */
export function catchAsyncErrors(): void {
  const router = express.Router();
  router.use((_req, _res, next) => next());
  const layer = Object.getPrototypeOf(router.stack[0]) as {
    handle_request: (this: { handle: RequestHandler }, req: Request, res: Response, next: NextFunction) => void;
  };
  layer.handle_request = function handleRequest(req, res, next) {
    if (this.handle.length > 3) {
      next();
      return;
    }
    try {
      const result: unknown = this.handle(req, res, next);
      if (result instanceof Promise) result.catch((err: unknown) => next(err ?? new Error('Error sin detalle')));
    } catch (err) {
      next(err);
    }
  };
}

/** Último manejador: responde sin mostrar detalles internos. */
export function finalErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = Number((err as { status?: unknown } | null)?.status);
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: status === 413 ? 'El envío es demasiado grande.' : 'La solicitud no es válida.' });
    return;
  }
  console.error('[error]', req.method, req.path, err instanceof Error ? err.stack : 'sin detalle');
  res.status(500).json({ error: 'No pudimos completar la solicitud. Vuelve a intentarlo.' });
}
