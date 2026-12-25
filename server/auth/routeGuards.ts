import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { resolveActor, type ActorRole } from './actor.ts';

/**
 * El navegador no decide quién es. Todo `actor_role` que llegue en el cuerpo o en la dirección se
 * reemplaza por el rol de la sesión verificada; sin sesión, es `public`. Las rutas que ya comparan
 * `actor_role` quedan protegidas sin tener que cambiarlas una por una. Los eventos de nodos federados
 * no se tocan: su ruta limita cada uno al permiso de la credencial, sin subirlo.
 */
export function trustServerRole(req: Request, _res: Response, next: NextFunction): void {
  const { role } = resolveActor(req);
  const body: unknown = req.body;
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const fields = body as Record<string, unknown>;
    fields.actor_role = role;
    if ('actor_label' in fields) fields.actor_label = role;
  }
  if ('actor_role' in req.query) req.query.actor_role = role;
  next();
}

const TEAM: ActorRole[] = ['super_admin', 'coordinator', 'official_media', 'field_reporter'];
/** Quienes reciben y entregan ayuda: el equipo y los gestores de centro. */
export const CENTER_TEAM: ActorRole[] = [...TEAM, 'center_admin'];
const ADMINS: ActorRole[] = ['super_admin', 'coordinator'];
export const REVIEWERS: ActorRole[] = ['super_admin', 'coordinator', 'official_media'];
export const VOLUNTEER_REVIEWERS: ActorRole[] = [...REVIEWERS, 'center_admin'];
export const PHASE2_MODERATORS: ActorRole[] = ['super_admin', 'official_media'];

function only(roles: ActorRole[]): RequestHandler {
  return (req, res, next) => {
    const actor = resolveActor(req);
    if (actor.authenticated && roles.includes(actor.role)) {
      res.setHeader('Cache-Control', 'no-store, private');
      next();
      return;
    }
    res.status(actor.authenticated ? 403 : 401).json({
      error: actor.authenticated
        ? 'Tu credencial no tiene permiso para hacer esto.'
        : 'Entra con tu credencial del equipo para hacer esto.',
    });
  };
}

/** ¿La sesión verificada tiene uno de estos roles? */
export function hasRole(req: Request, roles: ActorRole[]): boolean {
  const actor = resolveActor(req);
  return actor.authenticated && roles.includes(actor.role);
}
export const isTeam = (req: Request) => hasRole(req, TEAM);

/**
 * Rutas que `requireRole` no cubre dentro de su propio manejador. Debe llamarse antes de declararlas:
 * Express las recorre en orden.
 */
export function installRouteGuards(app: Express): void {
  // Inteligencia artificial: manda texto a un tercero y gasta cuota. Solo el equipo.
  app.use('/api/ai', only(CENTER_TEAM));
  app.post('/api/v1/factcheck/analyze', only(TEAM));
  app.post('/api/v1/ontology/reports/ai-plan', only(TEAM));

  // Voluntarios: revisar inscripciones y hacer tareas de verificación
  app.patch('/api/v1/volunteers/:id/review', only(VOLUNTEER_REVIEWERS));
  app.post('/api/v1/volunteers/worker-tasks/:taskId/claim', only(CENTER_TEAM));
  app.post('/api/v1/volunteers/worker-tasks/:taskId/submit', only(CENTER_TEAM));

  // Cambios que mandan otros nodos
  app.post('/api/v1/federated/deltas/sync', only(CENTER_TEAM));

  // Donaciones
  app.patch('/api/v1/donations/:folio/status', only(CENTER_TEAM));
  app.post('/api/v1/donations/:folio/confirm-qr', only(CENTER_TEAM));

  // Cruces de personas desaparecidas con IA
  app.post('/api/v2/reunification/ai-match', only(PHASE2_MODERATORS));

  // Servicios externos y registros internos
  app.get('/api/v1/audit', only(REVIEWERS));
  app.get('/api/v1/a2a/reports', only(TEAM));
  app.get('/api/v1/paquidermus/apps', only(ADMINS));
  app.post('/api/integrations/paquidermus/sync', only(ADMINS));
  app.post('/api/integrations/paquidermus/search', only(CENTER_TEAM));
  app.post('/api/v1/redir/custom-link', only(TEAM));
  app.post('/api/v1/ucan/mesh-sync', only(TEAM));
}
