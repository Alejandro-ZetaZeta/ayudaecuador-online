import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { curatorTokenHeader, jsonFetch, startTestServer, TEST_ADMIN_TOKEN, type StartedServer } from './helpers.ts';

const JSON_TYPE = { 'Content-Type': 'application/json' };
const ROAD = '/api/v1/infrastructure/inf_seed_v-05';

describe('permisos en el servidor', () => {
  let server: StartedServer;
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = JSON_TYPE) =>
    jsonFetch(server.baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const admin = curatorTokenHeader(TEST_ADMIN_TOKEN);

  before(async () => { server = await startTestServer({ PHASE2_AI_ENABLED: '' }); });
  after(async () => { await server.stop(); });

  it('declararse administrador en el navegador no da permisos', async () => {
    const lie = { actor_role: 'super_admin', status: 'atendido', action: 'approve', decision: 'approve' };
    const closed: [string, string][] = [
      ['PATCH', ROAD],
      ['PATCH', `${ROAD}/`],
      ['PATCH', '/API/V1/Infrastructure/inf_seed_v-05'],
      ['PATCH', '/api/v1/emergencies/emg_seed_v-14/status'],
      ['PATCH', '/api/v1/factcheck/x/review'],
      ['PATCH', '/api/v1/sources/x/review'],
      ['POST', '/api/v1/intake/in_seed_a-18/action'],
      ['PATCH', '/api/v1/volunteers/activities/x/verify'],
      ['PATCH', '/api/v1/governance/entities/x/status'],
      ['POST', '/api/v1/governance/entities/x/assign-manager'],
      ['PATCH', '/api/v1/donations/x/status'],
      ['POST', '/api/v1/donations/x/confirm-qr'],
      ['POST', '/api/v1/federated/custody/create'],
      ['POST', '/api/v1/federated/custody/x/transition'],
      ['POST', '/api/v2/reunification/cases/reu-p-1001/moderate'],
      ['POST', '/api/v2/reunification/claims/x/review'],
      ['POST', '/api/v2/reunification/matches/x/review'],
      ['POST', '/api/v2/reunification/ai-match'],
      ['POST', '/api/v1/paquidermus/apps'],
      ['POST', '/api/v1/redir/custom-link'],
      ['PATCH', '/api/v1/volunteers/x/review'],
      ['POST', '/api/v1/volunteers/worker-tasks/x/claim'],
      ['POST', '/api/v1/volunteers/worker-tasks/x/submit'],
      ['POST', '/api/v1/federated/deltas/sync'],
      ['POST', '/api/ai/triage-entity'],
      ['POST', '/api/ai/extract-needs'],
      ['POST', '/api/ai/classify-report'],
      ['POST', '/api/ai/citizen-match'],
      ['POST', '/api/v1/factcheck/analyze'],
      ['POST', '/api/v1/ontology/reports/ai-plan'],
    ];
    for (const [method, path] of closed) {
      assert.equal((await call(method, path, lie)).res.status, 401, `${method} ${path}`);
    }
    for (const path of ['/api/v1/audit', '/api/v1/a2a/reports', '/api/v1/paquidermus/apps', '/api/v1/messages/threads']) {
      assert.equal((await call('GET', `${path}?actor_role=super_admin`)).res.status, 401, path);
    }
    const rss = await call('POST', '/api/v1/intelligence/rss-sources', { ...lie, name: 'Prueba', url: 'https://example.com/rss' });
    assert.equal(rss.res.status, 401);
    const ucan = await call('POST', '/api/v1/ucan/issue', { ...lie, ability_can: 'lot/confirm', resource_with: 'ayudaec:lot:x' });
    assert.equal(ucan.res.status, 401);

    const roads = (await call('GET', '/api/v1/infrastructure')).body.reports as { id: string; status: string }[];
    assert.equal(roads.find((r) => r.id === 'inf_seed_v-05')?.status, 'en_evaluacion');
  });

  it('con credencial sí se puede, y queda registrado el rol real', async () => {
    const done = await call('PATCH', ROAD, { status: 'atendido', actor_role: 'public' }, admin);
    assert.equal(done.res.status, 200);
    const report = done.body.report as { status: string; history: { actor_role: string }[] };
    assert.equal(report.status, 'atendido');
    assert.equal(report.history.at(-1)?.actor_role, 'super_admin');
    // Coordinación no modera casos de personas
    const denied = await call('POST', '/api/v2/reunification/cases/reu-p-1001/moderate', { decision: 'approve' }, curatorTokenHeader());
    assert.equal(denied.res.status, 403);
  });

  it('la sesión funciona con cookie, sin enviar la credencial cada vez', async () => {
    const login = await call('POST', '/api/v1/auth/curator-session', { token: TEST_ADMIN_TOKEN });
    const cookie = login.res.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.equal((await call('GET', '/api/v1/audit', undefined, { cookie })).res.status, 200);
  });

  it('los reportes sin revisar no salen al público', async () => {
    const sent = await call('POST', '/api/v1/intake', {
      raw_input: 'PRUEBA vía inundada en el sector norte', category: 'via', province: 'Manabí', public_contact: '0991234567',
    });
    const { id } = sent.body.item as { id: string };
    for (const query of ['', '?curation_state=en_cola', '?include_discarded=true']) {
      const list = await call('GET', `/api/v1/intake${query}`);
      assert.ok(!JSON.stringify(list.body.items).includes(id), query);
      assert.ok((list.body.items as { curation_state: string }[]).every((i) => i.curation_state === 'aprobado'));
    }
    assert.ok(JSON.stringify((await call('GET', '/api/v1/intake', undefined, admin)).body.items).includes(id));

    const road = await call('POST', '/api/v1/infrastructure', {
      title: 'PRUEBA puente', description: 'PRUEBA sin revisar todavía', province: 'Manabí', latitude: -0.95, longitude: -80.7,
    });
    const { folio } = road.body.report as { folio: string };
    assert.ok(!JSON.stringify((await call('GET', '/api/v1/infrastructure')).body).includes(folio));
    assert.ok(JSON.stringify((await call('GET', '/api/v1/infrastructure', undefined, admin)).body).includes(folio));
  });

  it('un caso de persona se protege antes y después de aprobarse', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]).toString('base64');
    const sent = await call('POST', '/api/v2/reunification/cases', {
      subject_kind: 'person', direction: 'missing', full_name: 'Prueba María Zambrano Quijije', is_minor: false,
      physical_description: 'PRUEBA descripción suficiente', province: 'Manabí', canton: 'Manta', last_seen_zone: 'Centro',
      reporter_name: 'Familiar Prueba', reporter_contact: '0991234567', lopdp_consent_accepted: true,
      photo_data_url: `data:image/jpeg;base64,${jpeg}`,
    });
    assert.equal(sent.res.status, 201);
    const { id } = sent.body.case as { id: string };
    const list = async (query = '', headers?: Record<string, string>) =>
      (await call('GET', `/api/v2/reunification/cases${query}`, undefined, headers)).body;

    const before = await list('?status=pending_review');
    assert.deepEqual([before.cases, before.claims, before.matches, before.audit_logs], [[], [], [], []]);
    const claim = { relationship_type: 'Familiar', claimant_name: 'Prueba', claimant_contact: '0991234567', proof_description: 'PRUEBA de vínculo', in_person_id_agreed: true, lopdp_consent_accepted: true };
    assert.equal((await call('POST', `/api/v2/reunification/cases/${id}/claims`, claim)).res.status, 404);

    const ok = await call('POST', `/api/v2/reunification/cases/${id}/moderate`, { decision: 'approve', note: 'NOTA INTERNA' }, admin);
    assert.equal(ok.res.status, 200);
    const seen = ((await list()).cases as Record<string, unknown>[]).find((c) => c.id === id)!;
    assert.equal(seen.public_display_name, 'Prueba Z.');
    assert.equal(seen.photo_preview_url, null);
    assert.equal(seen.review_note, null);
    assert.ok(!((await list('?q=Quijije')).cases as unknown[]).length);
    assert.equal((await list('?review=1', admin) as { cases: { id: string; review_note: string }[] }).cases.find((c) => c.id === id)?.review_note, 'NOTA INTERNA');
  });

  it('nada de personas se envía a Google salvo que se encienda', async () => {
    assert.equal((await call('POST', '/api/v2/reunification/analyze-photo', {})).res.status, 503);
    assert.equal((await call('POST', '/api/v2/reunification/ai-match', {}, admin)).res.status, 503);
  });
});
