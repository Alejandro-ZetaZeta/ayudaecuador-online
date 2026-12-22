import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { resolveActor, type ActorRole } from './actor.ts';

/**
 * El navegador no decide quién es. Todo `actor_role` que llegue en el cuerpo o en la dirección se
 * reemplaza por el rol de la sesión verificada; sin sesión, es `public`. Las rutas que ya comparan
 * `actor_role` quedan protegidas sin tener que cambiarlas una por una.
 */
export function trustServerRole(req: Request, _res: Response, next: NextFunction): void {
  const { role } = resolveActor(req);
  const body: unknown = req.body;
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const fields = body as Record<string, unknown>;
    fields.actor_role = role;
    if ('actor_label' in fields) fields.actor_label = role;
    const deltas = Array.isArray(fields.events) ? fields.events : [fields.event];
    for (const delta of deltas) {
      if (delta && typeof delta === 'object') (delta as Record<string, unknown>).actor_role = role;
    }
  }
  if ('actor_role' in req.query) req.query.actor_role = role;
  next();
}

const TEAM: ActorRole[] = ['super_admin', 'coordinator', 'official_media', 'field_reporter'];
const ADMINS: ActorRole[] = ['super_admin', 'coordinator'];
const REVIEWERS: ActorRole[] = ['super_admin', 'coordinator', 'official_media'];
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

/** Debe llamarse antes de declarar las rutas: Express las recorre en orden. */
export function installRouteGuards(app: Express): void {
  // Cambian lo que ve la gente
  app.patch('/api/v1/infrastructure/:id', only(REVIEWERS));
  app.patch('/api/v1/emergencies/:id/status', only(PHASE2_MODERATORS));
  app.patch('/api/v1/factcheck/:id/review', only(PHASE2_MODERATORS));
  app.patch('/api/v1/sources/:code/review', only(REVIEWERS));
  app.post('/api/v1/intake/:id/action', only(TEAM));
  app.patch('/api/v1/volunteers/activities/:id/verify', only(REVIEWERS));
  app.patch('/api/v1/governance/entities/:id/status', only(REVIEWERS));
  app.post('/api/v1/governance/entities/:id/assign-manager', only(REVIEWERS));

  // Donaciones y custodia
  app.patch('/api/v1/donations/:folio/status', only(TEAM));
  app.post('/api/v1/donations/:folio/confirm-qr', only(TEAM));
  app.post('/api/v1/federated/custody/create', only(TEAM));
  app.post('/api/v1/federated/custody/:lotId/transition', only(TEAM));
  app.post('/api/v1/federated/deltas/sync', only(TEAM));

  // Personas desaparecidas
  app.post('/api/v2/reunification/cases/:id/moderate', only(PHASE2_MODERATORS));
  app.post('/api/v2/reunification/matches/:id/review', only(PHASE2_MODERATORS));
  app.post('/api/v2/reunification/claims/:id/review', only(PHASE2_MODERATORS));
  app.post('/api/v2/reunification/ai-match', only(PHASE2_MODERATORS));

  // Claves, servicios externos y registros internos
  app.get('/api/v1/audit', only(REVIEWERS));
  app.get('/api/v1/a2a/reports', only(TEAM));
  app.get('/api/v1/paquidermus/apps', only(ADMINS));
  app.post('/api/v1/paquidermus/apps', only(ADMINS));
  app.post('/api/v1/paquidermus/apps/:id/rotate', only(ADMINS));
  app.post('/api/v1/paquidermus/apps/:id/revoke', only(ADMINS));
  app.post('/api/integrations/paquidermus/sync', only(ADMINS));
  app.post('/api/v1/redir/custom-link', only(TEAM));
  app.post('/api/v1/redir/branded-domain', only(ADMINS));
}
