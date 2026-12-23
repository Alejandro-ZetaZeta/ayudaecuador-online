import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** Personas inventadas, una por rol. La contraseña es la misma para todas. */
export const PERSONAS = {
  super_admin: { usuario: 'admin', nombre: 'Ana Administra', grupos: ['ayudaec-super-admins'] },
  coordinator: { usuario: 'coordinacion', nombre: 'Carlos Coordina', grupos: ['ayudaec-coordinators'] },
  official_media: { usuario: 'medio', nombre: 'Mara Medios', grupos: ['ayudaec-editors'] },
  field_reporter: { usuario: 'reportero', nombre: 'Rita Reporta', grupos: ['ayudaec-reporters'] },
  center_admin: { usuario: 'gestor', nombre: 'Gloria Gestora', grupos: ['ayudaec-center-admins'] },
  sin_grupo: { usuario: 'nuevo', nombre: 'Nico Nuevo', grupos: [] as string[] },
} as const;
export const CLAVE = 'clave-inventada';
export const CLIENTE = { id: 'ayudaecuador', secreto: 'secreto-inventado' };

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const esc = (value: string) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const read = async (req: http.IncomingMessage) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return new URLSearchParams(raw);
};

/** Authentik de mentira: formulario de entrada y lo justo de OpenID Connect, con PKCE, nonce y firma de verdad. */
export async function simularAuthentik() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const codes = new Map<string, { usuario: string; nonce: string; challenge: string; redirect: string }>();
  let issuer = '';

  const server = http.createServer(async (req, res) => {
    const json = (body: object, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    const url = new URL(req.url!, issuer);
    const route = url.pathname.replace('/application/o/ayudaecuador', '');
    if (route === '/.well-known/openid-configuration') {
      return json({
        issuer,
        authorization_endpoint: `${issuer}authorize`, token_endpoint: `${issuer}token`, userinfo_endpoint: `${issuer}userinfo`,
        jwks_uri: `${issuer}jwks`, end_session_endpoint: `${issuer}end-session/`,
        response_types_supported: ['code'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
      });
    }
    if (route === '/jwks') return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
    if (route === '/authorize') {
      const q = url.searchParams;
      const redirect = q.get('redirect_uri') ?? '';
      if (!/^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/callback$/.test(redirect)) return json({ error: 'redirect_uri' }, 400);
      let aviso = '';
      if (req.method === 'POST') {
        const form = await read(req);
        const persona = Object.values(PERSONAS).find((p) => p.usuario === form.get('usuario'));
        if (persona && form.get('clave') === CLAVE) {
          const code = crypto.randomUUID();
          codes.set(code, { usuario: persona.usuario, nonce: q.get('nonce')!, challenge: q.get('code_challenge')!, redirect });
          return res.writeHead(303, { Location: `${redirect}?code=${code}&state=${encodeURIComponent(q.get('state')!)}` }).end();
        }
        aviso = '<p role="alert">Usuario o contraseña incorrectos</p>';
      }
      const cancelar = `${redirect}?error=access_denied&state=${encodeURIComponent(q.get('state') ?? '')}`;
      return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(
        `<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><link rel="icon" href="data:,"><title>Authentik simulado</title><h1>Authentik simulado</h1>${aviso}
        <form method="post" action="${esc(req.url!)}"><label>Usuario <input name="usuario"></label><label>Contraseña <input name="clave" type="password"></label><button>Continuar</button></form><a href="${esc(cancelar)}">Cancelar</a></html>`);
    }
    if (route === '/token') {
      const form = await read(req);
      const saved = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      const secret = form.get('client_secret') ?? Buffer.from((req.headers.authorization ?? '').slice(6), 'base64').toString().split(':')[1];
      if (!saved || saved.challenge !== challenge || saved.redirect !== form.get('redirect_uri') || secret !== CLIENTE.secreto) return json({ error: 'invalid_grant' }, 400);
      const persona = Object.values(PERSONAS).find((p) => p.usuario === saved.usuario)!;
      const now = Math.floor(Date.now() / 1000);
      const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({
        iss: issuer, aud: CLIENTE.id, sub: persona.usuario, name: persona.nombre, preferred_username: persona.usuario,
        groups: persona.grupos, nonce: saved.nonce, iat: now, exp: now + 300,
      })}`;
      return json({ access_token: 'acceso', token_type: 'Bearer', expires_in: 300, id_token: `${body}.${crypto.sign('sha256', Buffer.from(body), privateKey).toString('base64url')}` });
    }
    if (route === '/end-session/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!doctype html><link rel="icon" href="data:,"><h1>Saliste de Authentik</h1>');
    return json({}, 404);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}/application/o/ayudaecuador/`;
  return { issuer, cerrar: () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }) };
}
