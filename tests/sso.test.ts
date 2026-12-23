import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { curatorTokenHeader, getFreePort, jsonFetch, startTestServer, TEST_ADMIN_TOKEN, type StartedServer } from './helpers.ts';

const CLIENT = { id: 'ayudaecuador', secret: 'secreto-de-prueba' };
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

interface Person { groups?: string[]; onlyUserinfo?: boolean; nonce?: string; signWith?: crypto.KeyObject }

/** Authentik de mentira: lo justo de OpenID Connect para entrar de verdad, con PKCE y firma. */
async function fakeAuthentik() {
  const codes = new Map<string, { nonce: string; challenge: string; redirect: string }>();
  let person: Person = {};
  let issuer = '';
  const claims = () => ({ sub: 'u-1', name: 'Rosa Mera', preferred_username: 'rosa', ...(person.groups && { groups: person.groups }) });
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const server = http.createServer(async (req, res) => {
    const json = (body: object, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    const url = new URL(req.url!, issuer);
    if (url.pathname.endsWith('/.well-known/openid-configuration')) {
      return json({
        issuer,
        authorization_endpoint: `${issuer}authorize`,
        token_endpoint: `${issuer}token`,
        userinfo_endpoint: `${issuer}userinfo`,
        jwks_uri: `${issuer}jwks`,
        end_session_endpoint: `${issuer}end-session/`,
        response_types_supported: ['code'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['S256'],
      });
    }
    if (url.pathname.endsWith('/jwks')) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
    if (url.pathname.endsWith('/userinfo')) return json(claims());
    if (url.pathname.endsWith('/token')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      const saved = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
      const secret = form.get('client_secret') ?? Buffer.from((req.headers.authorization ?? '').slice(6), 'base64').toString().split(':')[1];
      if (!saved || saved.challenge !== challenge || saved.redirect !== form.get('redirect_uri') || secret !== CLIENT.secret) {
        return json({ error: 'invalid_grant' }, 400);
      }
      const now = Math.floor(Date.now() / 1000);
      const { groups, ...identity } = claims() as ReturnType<typeof claims> & { groups?: string[] };
      const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({
        ...identity, ...(!person.onlyUserinfo && groups && { groups }),
        iss: issuer, aud: CLIENT.id, iat: now, exp: now + 300, nonce: person.nonce ?? saved.nonce,
      })}`;
      const signature = crypto.sign('sha256', Buffer.from(body), person.signWith ?? privateKey).toString('base64url');
      return json({ access_token: 'acceso', token_type: 'Bearer', expires_in: 300, id_token: `${body}.${signature}` });
    }
    return json({}, 404);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}/application/o/ayudaecuador/`;
  return {
    issuer,
    stop: () => server.close(),
    /** Lo que pasa cuando la persona escribe bien su contraseña. */
    signIn(authorizeUrl: string, who: Person) {
      person = who;
      const url = new URL(authorizeUrl);
      const code = crypto.randomUUID();
      codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!, redirect: url.searchParams.get('redirect_uri')! });
      return `code=${code}&state=${url.searchParams.get('state')}`;
    },
  };
}

const cookieOf = (res: Response, name: string) =>
  res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`) && c.length > name.length + 1) ?? '';

describe('entrar con usuario y contraseña (Authentik)', () => {
  let authentik: Awaited<ReturnType<typeof fakeAuthentik>>;
  let server: StartedServer;
  /** Donde escucha de verdad la app; `server.baseUrl` se conoce solo al arrancar. */
  const get = (path: string, cookie = '') => fetch(`${server.baseUrl}${path}`, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });

  before(async () => {
    authentik = await fakeAuthentik();
    server = await startTestServer({
      AUTHENTIK_ISSUER_URL: authentik.issuer,
      AUTHENTIK_CLIENT_ID: CLIENT.id,
      AUTHENTIK_CLIENT_SECRET: CLIENT.secret,
      AUTHENTIK_REDIRECT_URI: 'http://127.0.0.1/api/auth/callback',
    });
  });

  after(async () => {
    await server?.stop();
    authentik?.stop();
  });

  async function start(view = 'voluntarios') {
    const res = await get(`/api/auth/login?volver=${view}`);
    return { authorize: res.headers.get('location')!, attempt: cookieOf(res, 'ayudaec_login'), raw: res.headers.getSetCookie().join() };
  }

  async function enter(who: Person) {
    const { authorize, attempt } = await start();
    const res = await get(`/api/auth/callback?${authentik.signIn(authorize, who)}`, attempt);
    return { location: res.headers.get('location'), session: cookieOf(res, 'ayudaec_curator'), raw: res.headers.getSetCookie().join() };
  }

  const me = async (cookie: string) => (await jsonFetch(`${server.baseUrl}/api/v1/auth/me`, { headers: { Cookie: cookie } })).body;

  it('manda a Authentik con PKCE, state y nonce, sin pedir el correo', async () => {
    const { authorize, raw } = await start();
    const url = new URL(authorize);
    assert.equal(url.href.startsWith(authentik.issuer), true);
    assert.equal(url.searchParams.get('scope'), 'openid profile');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(url.searchParams.get('state') && url.searchParams.get('nonce'));
    assert.match(raw, /HttpOnly/);
    assert.equal(authorize.includes(CLIENT.secret), false);
  });

  it('vuelve a la misma pestaña con su nombre y el rol de más permiso entre sus grupos', async () => {
    const { location, session, raw } = await enter({ groups: ['correo', 'ayudaec-reporters', 'ayudaec-coordinators'] });
    assert.equal(location, '/#voluntarios');
    assert.match(raw, /ayudaec_curator=[^,]*HttpOnly/);
    const body = await me(session);
    assert.deepEqual([body.authenticated, body.role, body.name, body.source, body.sso], [true, 'coordinator', 'Rosa Mera', 'sso', true]);
  });

  it('lee los grupos de userinfo si no vienen en el token', async () => {
    const { session } = await enter({ groups: ['ayudaec-super-admins'], onlyUserinfo: true });
    assert.equal((await me(session)).role, 'super_admin');
  });

  it('una cuenta sin grupo de la app no entra', async () => {
    for (const groups of [undefined, [], ['correo', 'super_admin']]) {
      const { location, session } = await enter({ groups });
      assert.equal(location, '/?entrar=sin-rol#voluntarios');
      assert.equal(session, '');
    }
  });

  it('rechaza una vuelta falsa: otro state, otro nonce, otra firma, sin intento o repetida', async () => {
    const groups = ['ayudaec-super-admins'];
    const { authorize, attempt } = await start();
    const good = authentik.signIn(authorize, { groups });
    const forged = await get(`/api/auth/callback?${good.replace(/state=.*/, 'state=otro')}`, attempt);
    assert.equal(forged.headers.get('location'), '/?entrar=no-disponible#voluntarios');
    assert.equal(cookieOf(forged, 'ayudaec_curator'), '');

    const withoutAttempt = await get(`/api/auth/callback?${good}`);
    assert.equal(withoutAttempt.headers.get('location'), '/?entrar=vencido#panel');

    assert.equal(cookieOf(await get(`/api/auth/callback?${good}`, attempt), 'ayudaec_curator') !== '', true);
    assert.equal(cookieOf(await get(`/api/auth/callback?${good}`, attempt), 'ayudaec_curator'), '');

    assert.equal((await enter({ groups, nonce: 'otro' })).session, '');
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    assert.equal((await enter({ groups, signWith: other })).session, '');
  });

  it('si la persona cancela, lo dice y no abre sesión', async () => {
    const { attempt } = await start();
    const res = await get('/api/auth/callback?error=access_denied', attempt);
    assert.equal(res.headers.get('location'), '/?entrar=cancelado#voluntarios');
  });

  it('no redirige a otra página', async () => {
    const { attempt } = await start(encodeURIComponent('//malo.example/x'));
    const res = await get('/api/auth/callback?error=access_denied', attempt);
    assert.equal(res.headers.get('location'), '/?entrar=cancelado#panel');
  });

  it('la cookie del intento no sirve como sesión, ni una sesión alterada', async () => {
    const { attempt } = await start();
    assert.equal((await me(attempt.replace('ayudaec_login', 'ayudaec_curator'))).authenticated, false);
    const { session } = await enter({ groups: ['ayudaec-reporters'] });
    const [body, mac] = decodeURIComponent(session.split('=')[1]).split('.');
    const payload = { ...JSON.parse(Buffer.from(body, 'base64url').toString()), role: 'super_admin' };
    const forged = `ayudaec_curator=${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${mac}`;
    assert.equal((await me(forged)).authenticated, false);
  });

  it('el registro de cambios dice quién fue', async () => {
    const { session } = await enter({ groups: ['ayudaec-coordinators'] });
    const infra = await jsonFetch(`${server.baseUrl}/api/v1/infrastructure`);
    const item = (infra.body.reports as { id: string }[])[0];
    const changed = await jsonFetch(`${server.baseUrl}/api/v1/infrastructure/${item.id}`, {
      method: 'PATCH',
      headers: { Cookie: session, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'en_evaluacion', note: 'prueba' }),
    });
    assert.equal(changed.res.status, 200, JSON.stringify(changed.body));
    const audit = await jsonFetch(`${server.baseUrl}/api/v1/audit`, { headers: curatorTokenHeader(TEST_ADMIN_TOKEN) });
    assert.ok((audit.body.entries as { actor_label: string }[]).some((e) => e.actor_label === 'Rosa Mera'));
  });

  it('al salir también da la dirección para cerrar Authentik', async () => {
    const { session } = await enter({ groups: ['ayudaec-coordinators'] });
    const out = await jsonFetch(`${server.baseUrl}/api/v1/auth/logout`, { method: 'POST', headers: { Cookie: session } });
    assert.equal(out.body.logout_url, `${authentik.issuer}end-session/`);
    const shared = await jsonFetch(`${server.baseUrl}/api/v1/auth/logout`, { method: 'POST' });
    assert.equal(shared.body.logout_url, null);
  });

  it('sin Authentik configurado, avisa y una sesión de cuenta deja de valer', async () => {
    const { session } = await enter({ groups: ['ayudaec-coordinators'] });
    const off = await startTestServer({ AUTHENTIK_ISSUER_URL: '', AUTHENTIK_CLIENT_ID: '', AUTHENTIK_CLIENT_SECRET: '' });
    try {
      const { body } = await jsonFetch(`${off.baseUrl}/api/v1/auth/me`, { headers: { Cookie: session } });
      assert.deepEqual([body.authenticated, body.sso], [false, false]);
      const res = await fetch(`${off.baseUrl}/api/auth/login`, { redirect: 'manual' });
      assert.equal(res.headers.get('location'), '/?entrar=no-disponible#panel');
    } finally {
      await off.stop();
    }
  });

  it('si Authentik está caído, lo dice en vez de colgarse', async () => {
    const down = await startTestServer({
      AUTHENTIK_ISSUER_URL: `http://127.0.0.1:${await getFreePort()}/x/`, AUTHENTIK_CLIENT_ID: 'x', AUTHENTIK_CLIENT_SECRET: 'x',
      AUTHENTIK_REDIRECT_URI: 'http://127.0.0.1/api/auth/callback',
    });
    try {
      const res = await fetch(`${down.baseUrl}/api/auth/login`, { redirect: 'manual' });
      assert.equal(res.headers.get('location'), '/?entrar=no-disponible#panel');
    } finally {
      await down.stop();
    }
  });
});
