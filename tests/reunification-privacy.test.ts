import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import {
  curatorTokenHeader, sha256Hex, startTestServer, TEST_ADMIN_TOKEN, TEST_CURATOR_TOKEN,
} from './helpers.ts';

const admin = curatorTokenHeader(TEST_ADMIN_TOKEN);
const media = curatorTokenHeader('demo-media');
const guest = { 'Content-Type': 'application/json' };
const report = {
  subject_kind: 'person', direction: 'missing', is_minor: true, full_name: 'Registro Simulado',
  approximate_age: 'edad de prueba', physical_description: 'Descripción ficticia ÚNICA-R7',
  province: 'Manabí', canton: 'Cantón de prueba', last_seen_zone: 'Sector simulado',
  reporter_name: 'Representante de prueba', reporter_contact: 'test@example.invalid',
  lopdp_consent_accepted: true, guardian_authorization: true,
};
const claim = {
  claimant_name: 'Familiar de prueba', claimant_contact: 'familia@example.invalid',
  relationship_type: 'Familiar directo', proof_description: 'Dato de verificación ficticio',
  lopdp_consent_accepted: true, in_person_id_agreed: true,
};

async function openServer(t: TestContext) {
  const server = await startTestServer({
    PERSISTENCE_DISABLED: '1', GEMINI_API_KEY: '',
    CURATOR_TOKENS: `super_admin:${sha256Hex(TEST_ADMIN_TOKEN)},official_media:${sha256Hex('demo-media')},coordinator:${sha256Hex(TEST_CURATOR_TOKEN)}`,
  });
  t.after(() => server.stop());
  return async function request(path: string, status = 200, headers: Record<string, string> = guest, body?: object) {
    const res = await fetch(server.baseUrl + '/api/v2/reunification/' + path, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status, path + ' ' + (data.error ?? ''));
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    return data;
  };
}

test('el directorio excluye a menores incluso después de aprobación y con sesión abierta', async t => {
  const request = await openServer(t);
  const initial = await request('cases');
  await request('cases', 422, guest, { ...report, is_minor: undefined });
  await request('cases', 422, guest, { ...report, guardian_authorization: false });
  await request('cases', 422, guest, { ...report, photo_data_url: 'data:image/png;base64,AA==' });
  const created = await request('cases', 201, guest, report);
  assert.equal(created.case.status, 'pending_review');
  assert.deepEqual(Object.keys(created.case).sort(), ['case_code', 'id', 'status']);
  assert.deepEqual(created.summary, initial.summary);
  const id = created.case.id;
  await request('cases?review=1', 401);
  await request('cases?review=1', 403, curatorTokenHeader());
  const pending = await request('cases?review=1&q=única-r7', 200, admin);
  assert.equal(pending.cases[0].id, id);
  assert.equal(pending.cases[0].photo_preview_url, null);
  assert.doesNotMatch(JSON.stringify(pending), /test@example|Registro Simulado/);
  const decision = { decision: 'approve', actor_role: 'super_admin', note: 'Observación interna' };
  await request(`cases/${id}/moderate`, 401, guest, decision);
  await request(`cases/${id}/moderate`, 404, media, decision);
  await request(`cases/${id}/moderate`, 200, admin, decision);
  for (const [url, headers] of [
    ['cases', guest], ['cases?status=active&q=única-r7', guest], ['cases?kind=person', admin],
    ['cases?review=1', media],
  ] as const) {
    const data = await request(url, 200, headers);
    assert.doesNotMatch(JSON.stringify(data), /única-r7|Observación interna|Sector simulado/i);
    assert.ok(data.cases.every((c: { is_minor: boolean }) => !c.is_minor));
  }
  assert.deepEqual((await request('cases')).summary, initial.summary);
  await request(`cases/${id}/claims`, 404, guest, claim);
  await request(`cases/${id}/claims`, 404, media, claim);
  const received = await request(`cases/${id}/claims`, 201, admin, claim);
  const verify = `claims/${received.claim.id}/review`;
  const approval = { decision: 'authorize_supervised', actor_role: 'super_admin' };
  await request(verify, 401, guest, approval);
  await request(verify, 404, media, approval);
  await request(verify, 422, admin, approval);
  await request(verify, 422, admin, { ...approval, identity_verified: true, authority_present: true });
  await request(`cases/${id}/moderate`, 409, admin, { decision: 'mark_reunited' });
  await request(verify, 200, admin, { ...approval, identity_verified: true, relationship_verified: true, authority_present: true });
  const visitor = await request('cases');
  for (const k of ['matches', 'claims', 'audit_logs']) assert.deepEqual(visitor[k], []);
  const closed = await request(`cases/${id}/moderate`, 200, admin, { decision: 'mark_reunited' });
  assert.equal(closed.case.status, 'reunited');
  assert.doesNotMatch(JSON.stringify(closed), /única-r7/i);
  const staff = await request('cases?review=1', 200, admin);
  assert.ok(staff.audit_logs.some((e: { action: string }) => e.action === 'private_cases_read'));
  assert.doesNotMatch(JSON.stringify(staff), /única-r7|Familiar directo|Observación interna|Sector simulado/i);
  assert.equal(staff.claims.length, 0);
  await request(`cases/${id}/moderate`, 404, admin, decision);
});

test('las mascotas aprobadas siguen visibles sin notas internas ni reclamos privados', async t => {
  const request = await openServer(t);
  const result = await request('cases', 201, guest, { ...report, is_minor: false, subject_kind: 'pet', full_name: 'Mascota R8' });
  const id = result.case.id;
  const query = 'cases?q=Mascota%20R8';
  assert.equal((await request(query)).cases.length, 0);
  await request(`cases/${id}/moderate`, 200, media, { decision: 'approve', note: 'Detalle reservado' });
  const active = (await request(query)).cases[0];
  assert.equal(active.id, id);
  assert.equal(active.review_note, null);
  await request(`cases/${id}/claims`, 201, guest, claim);
  assert.equal((await request('cases')).claims.length, 0);
  assert.equal((await request('cases?review=1', 200, media)).claims.length, 1);
  await request(`cases/${id}/moderate`, 200, media, { decision: 'archive' });
  assert.equal((await request(query)).cases.length, 0);
  await request(`cases/${id}/claims`, 404, guest, claim);
});

test('el modo público conserva sus contadores incluso con credenciales y la vista editorial excluye menores', async t => {
  const request = await openServer(t);
  const initial = await request('cases');
  const { case: { id } } = await request('cases', 201, guest, report);
  await request(`cases/${id}/moderate`, 200, admin, { decision: 'approve' });
  const pet = await request('cases', 201, guest, { ...report, subject_kind: 'pet', is_minor: false, full_name: 'Mascota R9' });
  for (const headers of [guest, admin, media]) {
    const data = await request('cases?review=0', 200, headers);
    assert.deepEqual(data.summary, initial.summary);
    assert.equal(data.review_summary, undefined);
    assert.deepEqual(data.audit_logs, []);
    assert.deepEqual(data.claims, []);
    assert.ok(data.cases.every((x: { id: string }) => x.id !== id && x.id !== pet.case.id));
  }
  const editorial = await request('cases', 200, media);
  assert.ok(editorial.cases.some((x: { id: string }) => x.id === pet.case.id));
  assert.ok(editorial.cases.every((x: { is_minor: boolean }) => !x.is_minor));
  assert.ok(editorial.audit_logs.length > 0);
  assert.ok(editorial.audit_logs.every((x: { actor_role: string }) => x.actor_role === 'official_media'));
  const team = await request('cases?review=1', 200, admin);
  assert.equal(team.review_summary.total_cases, team.cases.length);
  assert.deepEqual(team.summary, initial.summary);
  assert.ok(team.review_summary.total_cases > editorial.review_summary.total_cases);
  await request(`cases/${pet.case.id}/moderate`, 200, media, { decision: 'approve' });
  await request(`cases/${pet.case.id}/moderate`, 200, media, { decision: 'approve' });
  assert.equal((await request('cases')).summary.total_cases, initial.summary.total_cases + 1);
  await request(`cases/${pet.case.id}/moderate`, 200, media, { decision: 'archive' });
  assert.deepEqual((await request('cases')).summary, initial.summary);
});

test('el vencimiento retira el expediente y sus registros asociados en memoria', async () => {
  const store = await import('../server/reunificationStore.ts');
  const minor = store.listPublicCases({}, 'super_admin').find(x => x.is_minor)!;
  assert.ok(minor);
  const record = store.getInternalRecordById(minor.id)!;
  const other = store.listPublicCases({}, 'super_admin').find(x => !x.is_minor)!;
  const candidate = store.getInternalRecordById(other.id)!;
  candidate.expires_at = new Date(Date.parse(minor.expires_at) + 60_000).toISOString();
  const verification = store.createClaimRequest({ caseRecord: record, ...claim, claimant_ip_hmac: 'simulado' });
  assert.ok(typeof verification === 'object');
  const suggestion = store.upsertAiMatchCandidate({
    source: candidate, candidate: record, affinity_band: 'baja', ai_rationale: 'Simulada',
    matching_signals: [], divergences: [], verification_checklist: [],
  });
  assert.equal(store.listPublicClaims('super_admin').some(x => x.id === verification.id), true);
  assert.equal(store.listMatches('official_media').some(x => x.id === suggestion.id), false);
  assert.equal(store.listMatches('super_admin').some(x => x.id === suggestion.id), false);
  assert.ok(store.purgeExpiredReunification(Date.parse(minor.expires_at)) >= 1);
  assert.equal(store.getInternalRecordById(minor.id), undefined);
  assert.equal(store.listPublicClaims('super_admin').some(x => x.id === verification.id), false);
  assert.equal(store.getInternalRecordById(candidate.id), candidate);
  assert.equal(store.reviewMatchCandidate(suggestion.id, 'confirm_reunion', 'super_admin', ''), null);
  assert.equal(store.findClaimCase(verification.id), undefined);
  assert.doesNotMatch(JSON.stringify(store.listAuditLogs('super_admin')), new RegExp(minor.case_code));
  assert.equal(store.purgeExpiredReunification(Date.parse(minor.expires_at)), 0);
});

test('rechazar y archivar retiran de forma inmediata los expedientes de menores', async t => {
  const request = await openServer(t);
  for (const decision of ['reject', 'archive']) {
    const { case: { id } } = await request('cases', 201, guest, report);
    await request(`cases/${id}/moderate`, 200, admin, { decision });
    await request(`cases/${id}/moderate`, 404, admin, { decision: 'approve' });
    assert.equal((await request('cases?review=1&q=única-r7', 200, admin)).cases.length, 0);
  }
});
