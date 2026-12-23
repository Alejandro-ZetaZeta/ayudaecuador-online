import { Router, type Request, type Response } from 'express';
import * as oidc from 'openid-client';
import {
  clearLoginCookie, issueLoginCookie, issueSsoSessionCookie, readLoginCookie, ssoAccount, ssoConfigured, type ActorRole,
} from './actor.ts';
import { rememberManager } from '../centersStore.ts';

/**
 * Entrar con usuario y contraseña mediante Authentik (OpenID Connect, código de autorización con PKCE).
 * La contraseña se escribe en Authentik: esta app nunca la ve. El rol sale de los grupos de la persona.
 */

/** Del rol con más permiso al de menos: si alguien está en varios grupos, vale el primero. */
const GROUP_ROLES: [group: string, role: ActorRole][] = [
  ['ayudaec-super-admins', 'super_admin'],
  ['ayudaec-coordinators', 'coordinator'],
  ['ayudaec-editors', 'official_media'],
  ['ayudaec-center-admins', 'center_admin'],
  ['ayudaec-reporters', 'field_reporter'],
];

export function roleFromGroups(groups: unknown): ActorRole | null {
  if (!Array.isArray(groups)) return null;
  return GROUP_ROLES.find(([group]) => groups.includes(group))?.[1] ?? null;
}

const env = (name: string) => process.env[name]?.trim() ?? '';

function redirectUri(): URL {
  return new URL(env('AUTHENTIK_REDIRECT_URI') || '/api/auth/callback', env('APP_URL') || undefined);
}

let provider: Promise<oidc.Configuration> | null = null;

function discover(): Promise<oidc.Configuration> {
  provider ??= (async () => {
    const issuer = new URL(env('AUTHENTIK_ISSUER_URL').replace(/\/*$/, '/'));
    // Sin HTTPS solo contra la propia máquina, para desarrollar y probar
    const local = ['localhost', '127.0.0.1'].includes(issuer.hostname);
    return oidc.discovery(issuer, env('AUTHENTIK_CLIENT_ID'), env('AUTHENTIK_CLIENT_SECRET'), undefined, {
      timeout: 10,
      // La librería no comprueba la firma del token si no se le pide
      execute: [oidc.enableNonRepudiationChecks, ...(local ? [oidc.allowInsecureRequests] : [])],
    });
  })().catch((err) => {
    provider = null;
    throw err;
  });
  return provider;
}

/** Dónde cerrar también la sesión de Authentik: si no, en un equipo compartido se volvería a entrar sin contraseña. */
export async function ssoLogoutUrl(): Promise<string | null> {
  try {
    return (await discover()).serverMetadata().end_session_endpoint ?? null;
  } catch {
    return null;
  }
}

/** Pestaña del panel a la que volver. Solo un nombre: nunca una dirección completa. */
const safeView = (value: unknown) => (typeof value === 'string' && /^[\w-]{1,80}$/.test(value) ? value : 'panel');

type Problem = 'no-disponible' | 'cancelado' | 'sin-rol' | 'vencido';

function fail(res: Response, problem: Problem, view = 'panel'): void {
  res.redirect(302, `/?entrar=${problem}#${view}`);
}

function log(step: string, err: unknown): void {
  const { code, message, cause } = err as { code?: string; message?: string; cause?: { message?: string } };
  console.error(`[authentik] ${step}: ${code ?? ''} ${message ?? err} ${cause?.message ?? ''}`.trim());
}

export function createSsoRouter(): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  router.get('/login', async (req: Request, res: Response) => {
    const view = safeView(req.query.volver);
    if (!ssoConfigured()) return fail(res, 'no-disponible', view);
    try {
      const callback = redirectUri();
      // La cookie de este intento debe quedar en el mismo dominio al que vuelve Authentik
      if (req.hostname !== callback.hostname && !req.query.dominio) {
        return res.redirect(302, `${callback.origin}/api/auth/login?dominio=1&volver=${view}`);
      }
      const config = await discover();
      const verifier = oidc.randomPKCECodeVerifier();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      issueLoginCookie(res, { state, nonce, verifier, view });
      res.redirect(302, oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback.href,
        scope: 'openid profile',
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce,
      }).href);
    } catch (err) {
      log('no se pudo iniciar', err);
      fail(res, 'no-disponible', view);
    }
  });

  router.get('/callback', async (req: Request, res: Response) => {
    const attempt = readLoginCookie(req);
    clearLoginCookie(res);
    if (!ssoConfigured()) return fail(res, 'no-disponible');
    if (!attempt) return fail(res, 'vencido');
    if (req.query.error === 'access_denied') return fail(res, 'cancelado', attempt.view);
    try {
      const config = await discover();
      const current = redirectUri();
      current.search = new URL(req.originalUrl, current).search;
      const tokens = await oidc.authorizationCodeGrant(config, current, {
        pkceCodeVerifier: attempt.verifier,
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        idTokenExpected: true,
      });
      let person: Record<string, unknown> & { sub: string } = tokens.claims()!;
      if (!Array.isArray(person.groups)) {
        person = { ...person, ...await oidc.fetchUserInfo(config, tokens.access_token, person.sub) };
      }
      const role = roleFromGroups(person.groups);
      if (!role) return fail(res, 'sin-rol', attempt.view);
      const found = [person.name, person.preferred_username].find((v) => typeof v === 'string' && v.trim()) as string | undefined;
      const name = (found ?? 'Equipo').trim().slice(0, 60);
      if (role === 'center_admin') {
        // Si no se pudo anotar, igual entra: se anota la próxima vez
        try { rememberManager(ssoAccount(person.sub), name); } catch (err) { log('no se pudo anotar al gestor', err); }
      }
      issueSsoSessionCookie(res, { role, sub: person.sub, name });
      res.redirect(302, `/#${attempt.view}`);
    } catch (err) {
      log('no se pudo completar', err);
      fail(res, 'no-disponible', attempt.view);
    }
  });

  return router;
}
