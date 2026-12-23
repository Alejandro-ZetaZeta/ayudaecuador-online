import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { curatorTokenHeader, startTestServer, TEST_ADMIN_TOKEN } from './helpers.ts';

const admin = curatorTokenHeader(TEST_ADMIN_TOKEN);
const visitor = { 'Content-Type': 'application/json' };
const requestMatch = { source_case_id: 'reu-m-2001', subject_kind: 'pet', external_analysis_approved: true };

async function fixture(t: TestContext, enabled = true) {
  const dir = await mkdtemp(join(tmpdir(), 'pet-ai-'));
  const log = join(dir, 'requests.jsonl');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await startTestServer({
    NODE_OPTIONS: '--import=./tests/fixtures/pet-ai.mjs', PET_AI_LOG: log,
    PHASE2_PET_AI_ENABLED: String(enabled), GEMINI_API_KEY: 'prueba-local', PERSISTENCE_DISABLED: '1',
  });
  t.after(() => server.stop());
  return {
    log,
    async call(path: string, status: number, payload?: unknown, headers = admin) {
      const result = await fetch(server.baseUrl + '/api/v2/reunification/' + path, {
        method: payload ? 'POST' : 'GET', headers, body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = await result.json();
      assert.equal(result.status, status, path + ' ' + (data.error || ''));
      if (!path.startsWith('cases')) assert.match(result.headers.get('cache-control') || '', /no-store/);
      return data;
    },
  };
}

test('la clave global del proveedor no habilita la IA de reunificación', async t => {
  const { call, log } = await fixture(t, false);
  await call('ai-match', 503, requestMatch);
  await call('analyze-photo', 503, requestMatch);
  assert.equal((await call('matches', 200)).enabled, false);
  await assert.rejects(readFile(log), { code: 'ENOENT' });
});

test('la IA requiere sesión, autorización de cada envío y una mascota activa', async t => {
  const { call, log } = await fixture(t);
  await call('matches', 401, undefined, visitor);
  await call('ai-match', 401, { ...requestMatch, actor_role: 'super_admin' }, visitor);
  await call('ai-match', 403, requestMatch, curatorTokenHeader());
  await call('analyze-photo', 401, requestMatch, visitor);
  await call('matches/ejemplo/review', 401, { decision: 'confirm_reunion', actor_role: 'super_admin' }, visitor);
  for (const route of ['ai-match', 'analyze-photo']) {
    await call(route, 422, { ...requestMatch, external_analysis_approved: false });
    await call(route, 422, { ...requestMatch, subject_kind: undefined });
    await call(route, 422, { ...requestMatch, subject_kind: 'person' });
  }
  for (const id of ['reu-p-1001', 'reu-p-1003', 'reu-m-2003', 'ausente']) {
    await call('ai-match', 404, { ...requestMatch, source_case_id: id });
  }
  await call('ai-match', 422, { ...requestMatch, query_photo_data_url: 'no-es-una-foto' });
  await call('analyze-photo', 422, { ...requestMatch, photo_data_url: 'no-es-una-foto' });
  await assert.rejects(readFile(log), { code: 'ENOENT' });
});

test('solo se comparan rasgos permitidos y el resultado queda pendiente de revisión privada', async t => {
  const { call, log } = await fixture(t);
  const data = await call('ai-match', 200, requestMatch);
  assert.equal(data.matches.length, 1);
  const match = data.matches[0];
  assert.equal(match.human_status, 'pending_human_review');
  assert.equal(match.candidate_case_id, 'reu-m-2002');
  const wire = await readFile(log, 'utf8');
  assert.doesNotMatch(wire, /REU-|Canela \(demo\)|Primavera|Durán|Guayas|Guayaquil|demo-|contacto|nombre|canton|last_seen|display_name|photo_data/i);
  const sent = JSON.parse(wire);
  assert.equal(sent.store, false);
  assert.equal(typeof sent.input, 'string');
  const payload = JSON.parse(sent.input);
  assert.ok(payload.caso_origen.rasgos.includes('rojo'));
  assert.ok(payload.candidatos_activos_opuestos.every((c: { case_id: string }) => /^m\d+$/.test(c.case_id)));
  const publicView = await call('cases', 200, undefined, visitor);
  assert.deepEqual(publicView.matches, []);
  assert.doesNotMatch(JSON.stringify(publicView.audit_logs), /REU-M-2026|mch-|Contrastar con un revisor/);
  assert.equal((await call('matches', 200)).matches.length, 1);
  const reviewUrl = `matches/${match.id}/review`;
  await call(reviewUrl, 401, { actor_role: 'super_admin', decision: 'confirm_reunion' }, visitor);
  const reviewed = await call(reviewUrl, 200, { actor_role: 'public', decision: 'dismiss' });
  assert.equal(reviewed.match.human_status, 'dismissed');
  assert.equal(reviewed.match.human_reviewer_role, 'super_admin');
  const rerun = await call('ai-match', 200, requestMatch);
  assert.equal(rerun.matches[0].human_status, 'dismissed');
  const after = await call('cases', 200, undefined, visitor);
  assert.doesNotMatch(JSON.stringify(after.audit_logs), /REU-M-2026|mch-|Contrastar con un revisor/);
});

// Lienzo de 2 × 2 píxeles, sin datos reales.
const pixel = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBAUEBAYFBQUGBgYHCQ4JCQgICRINDQoOFRIWFhUSFBQXGiEcFxgfGRQUHScdHyIjJSUlFhwpLCgkKyEkJST/2wBDAQYGBgkICREJCREkGBQYJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCT/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJUAB//Z', 'base64');

test('la copia enviada descarta comentarios, EXIF y perfiles de color incluso con autorización', async t => {
  const { call, log } = await fixture(t);
  const field = Buffer.from('ubicacion-simulada');
  const extra = [0xe1, 0xe2, 0xfe].flatMap(code => [Buffer.from([0xff, code, 0, field.length + 2]), field]);
  const tagged = Buffer.concat([pixel.subarray(0, 2), ...extra, pixel.subarray(2)]);
  const photo = 'data:image/jpeg;base64,' + tagged.toString('base64');
  await call('analyze-photo', 422, { ...requestMatch, subject_kind: 'person', photo_data_url: photo });
  await call('analyze-photo', 422, { ...requestMatch, photo_data_url: photo.slice(0, -10) });
  await call('analyze-photo', 200, { ...requestMatch, photo_data_url: photo });
  const compared = await call('ai-match', 200, { ...requestMatch, query_photo_data_url: photo });
  assert.equal(compared.used_image_input, true);
  const sent = (await readFile(log, 'utf8')).trim().split('\n');
  assert.equal(sent.length, 2);
  for (const line of sent) {
    const request = JSON.parse(line);
    assert.equal(request.store, false);
    const image = Buffer.from(request.input[0].data, 'base64');
    assert.equal(image.includes(field), false);
    assert.equal(image.subarray(0, 4).toString('hex'), 'ffd8ffdb');
    assert.equal(image.subarray(-2).toString('hex'), 'ffd9');
  }
});

test('no se reutilizan fotos ni texto libre de un expediente aprobado', async t => {
  const { call, log } = await fixture(t);
  const created = await call('cases', 201, {
    subject_kind: 'pet', direction: 'missing', full_name: 'Mascota ficticia 117',
    physical_description: 'Pelaje blanco con identificador ficticio 789-A',
    distinctive_marks: 'Una mancha marrón. Contacto ficticio demo@example.invalid',
    province: 'Manabí', canton: 'Lugar inventado', last_seen_zone: 'Sector A de ensayo',
    reporter_name: 'Prueba', reporter_contact: 'demo@example.invalid',
    photo_data_url: 'data:image/jpeg;base64,' + pixel.toString('base64'),
    lopdp_consent_accepted: true,
  });
  const id = created.case.id;
  await call(`cases/${id}/moderate`, 200, { decision: 'approve', actor_role: 'super_admin' });
  const data = await call('ai-match', 200, { ...requestMatch, source_case_id: id });
  assert.equal(data.used_image_input, false);
  const wire = await readFile(log, 'utf8');
  assert.doesNotMatch(wire, /789-A|fictici|example|Manabí|Sector A|REU-|reu-|jpeg/i);
  const payload = JSON.parse(JSON.parse(wire).input);
  assert.ok(payload.caso_origen.rasgos.includes('blanco'));
  assert.ok(payload.caso_origen.rasgos.includes('marrón'));
  await call(`cases/${id}/moderate`, 200, { decision: 'archive', actor_role: 'super_admin' });
  assert.deepEqual((await call('matches', 200)).matches, []);
  await call(`matches/${data.matches[0].id}/review`, 404, { decision: 'confirm_reunion' });
});
