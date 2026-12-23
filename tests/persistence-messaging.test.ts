import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, sha256Hex, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

test('persiste hilos, mensajes, estado y sesiones verificadas al reiniciar', { timeout: 90000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-persist-messaging-'));
  const env = { PERSISTENCE_DIR: dataDir };
  let server: StartedServer | null = await startTestServer(env);

  try {
    const post = async (route: string, payload: Record<string, unknown>, headers: Record<string, string> = {}) => {
      const { res, body } = await jsonFetch(`${server!.baseUrl}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...teamHeaders(payload?.actor_role), ...headers },
        body: JSON.stringify(payload),
      });
      return { status: res.status, body: body as Record<string, any> };
    };

    // 1. Sesión verificada
    const identity = await post('/api/v1/identity/session', {
      full_name: 'Ana Prueba Persistencia',
      id_document: '1712345678',
      organization: 'Organización de prueba',
      role_declared: 'ciudadano',
    });
    assert.equal(identity.status, 201, JSON.stringify(identity.body));
    const token = String(identity.body.token || '');
    const senderId = String(identity.body.session?.sender_id || '');
    assert.ok(token.length >= 24, 'la sesión debe devolver un token');
    assert.ok(senderId, 'la sesión debe devolver sender_id');

    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // 2. Hilo con mensaje inicial
    const created = await post(
      '/api/v1/messages/threads',
      {
        target_slug: 'mtdh-azuay-cuenca-sucre',
        target_name: 'Centro de acopio de prueba',
        subject: 'Consulta persistente',
        message: 'Mensaje inicial de prueba persistente.',
      },
      authHeaders
    );
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const threadId = String(created.body.thread?.id || '');
    const folio = String(created.body.thread?.folio || '');
    assert.ok(threadId && folio, 'el hilo debe tener id y folio');
    assert.equal(created.body.thread?.messages?.length, 1);

    // 3. Respuesta en el hilo
    const reply = await post(
      `/api/v1/messages/threads/${encodeURIComponent(threadId)}/reply`,
      { message: 'Respuesta de prueba persistente.' },
      authHeaders
    );
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    assert.equal(reply.body.thread?.messages?.length, 2);

    // 4. Cambio de estado del hilo (bloqueo por moderador)
    const flagResponse = await jsonFetch(
      `${server.baseUrl}/api/v1/messages/threads/${encodeURIComponent(threadId)}/flag`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...teamHeaders('super_admin') },
        body: JSON.stringify({
          status: 'bloqueado',
          actor_role: 'super_admin',
          reason: 'Bloqueo de prueba persistente',
        }),
      }
    );
    assert.equal(flagResponse.res.status, 200, JSON.stringify(flagResponse.body));
    assert.equal((flagResponse.body as any).thread?.status, 'bloqueado');

    // 5. Comprobar el snapshot en disco
    const snapshotPath = path.join(dataDir, 'messaging.json');
    assert.ok(fs.existsSync(snapshotPath), 'debe existir messaging.json');
    const rawSnapshot = fs.readFileSync(snapshotPath, 'utf8');
    assert.ok(!rawSnapshot.includes(token), 'el snapshot no debe contener el token en claro');

    const envelope = JSON.parse(rawSnapshot) as {
      version: number;
      data: { threads: Array<Record<string, any>>; sessions: Array<Record<string, any>> };
    };
    assert.equal(envelope.version, 1);

    const persistedThread = envelope.data.threads.find((t) => t.id === threadId);
    assert.ok(persistedThread, 'el snapshot debe contener el hilo');
    assert.equal(persistedThread.folio, folio);
    assert.equal(persistedThread.status, 'bloqueado');
    assert.equal(persistedThread.flag_reason, 'Bloqueo de prueba persistente');
    assert.equal(persistedThread.creator_sender_id, senderId);
    assert.equal(persistedThread.messages.length, 2);
    assert.equal(persistedThread.messages[1].body, 'Respuesta de prueba persistente.');

    const persistedSession = envelope.data.sessions.find(
      (s) => s.token_hash === sha256Hex(token)
    );
    assert.ok(persistedSession, 'el snapshot debe contener la sesión por hash del token');
    assert.equal(persistedSession.sender_id, senderId);
    assert.equal(persistedSession.role_declared, 'ciudadano');
    assert.equal(
      Object.prototype.hasOwnProperty.call(persistedSession, 'token'),
      false,
      'la sesión persistida no debe incluir un campo token'
    );

    // 6. Reinicio real con el mismo directorio de persistencia
    await server.stop();
    server = await startTestServer(env);

    const get = async (route: string, headers: Record<string, string> = {}) => {
      const { res, body } = await jsonFetch(`${server!.baseUrl}${route}`, { headers });
      assert.equal(res.status, 200, `${route} respondió ${res.status}`);
      return body as Record<string, any>;
    };

    const listed = await get('/api/v1/messages/threads', { Authorization: `Bearer ${token}` });
    const matchingThreads = (listed.threads as Array<Record<string, any>>).filter(
      (t) => t.id === threadId
    );
    assert.equal(matchingThreads.length, 1, 'el hilo no debe duplicarse tras el reinicio');
    assert.equal(matchingThreads[0].folio, folio);
    assert.equal(matchingThreads[0].status, 'bloqueado');
    assert.equal(matchingThreads[0].flag_reason, 'Bloqueo de prueba persistente');
    assert.equal(matchingThreads[0].messages.length, 2);
    assert.equal(matchingThreads[0].messages[0].body, 'Mensaje inicial de prueba persistente.');

    const blockedReply = await post(
      `/api/v1/messages/threads/${encodeURIComponent(threadId)}/reply`,
      { message: 'No debería pasar.' },
      authHeaders
    );
    assert.equal(blockedReply.status, 403, JSON.stringify(blockedReply.body));
    assert.match(String(blockedReply.body.error || ''), /bloqueada/i);

    // La sesión verificada sigue resolviendo después del reinicio.
    const secondThread = await post(
      '/api/v1/messages/threads',
      {
        target_slug: 'mtdh-azuay-cuenca-sucre',
        target_name: 'Centro de acopio de prueba',
        subject: 'Segunda consulta tras reinicio',
        message: 'La sesión verificada sigue activa tras reiniciar.',
      },
      authHeaders
    );
    assert.equal(secondThread.status, 201, JSON.stringify(secondThread.body));
    assert.equal(secondThread.body.thread?.creator_sender_id, senderId);

    // El snapshot reescrito no duplica ni el hilo ni la sesión.
    const afterRestart = JSON.parse(fs.readFileSync(snapshotPath, 'utf8')) as {
      data: { threads: Array<Record<string, any>>; sessions: Array<Record<string, any>> };
    };
    assert.equal(
      afterRestart.data.threads.filter((t) => t.id === threadId).length,
      1,
      'el hilo persistido debe seguir único'
    );
    assert.equal(
      afterRestart.data.sessions.filter((s) => s.token_hash === sha256Hex(token)).length,
      1,
      'la sesión persistida debe seguir única'
    );
  } finally {
    if (server) await server.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
