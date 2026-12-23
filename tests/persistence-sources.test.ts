import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

test('persiste fuentes, revisión, auditoría y flags de redacción al reiniciar', { timeout: 90000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-sources-'));
  const env = { PERSISTENCE_DIR: dataDir };
  const snapshotPath = path.join(dataDir, 'sources.json');
  let server: StartedServer | null = await startTestServer(env);

  try {
    const request = async (
      route: string,
      method: string,
      payload?: Record<string, unknown>
    ) => {
      const { res, body } = await jsonFetch(`${server!.baseUrl}${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...teamHeaders(payload?.actor_role) },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      return { status: res.status, body: body as Record<string, any> };
    };

    const initial = await request('/api/v1/sources', 'GET');
    assert.equal(initial.status, 200, JSON.stringify(initial.body));
    const totalBeforeCreate = Number(initial.body.counts?.total || 0);
    assert.ok(totalBeforeCreate > 0, 'debe haber seeds iniciales');

    const created = await request('/api/v1/sources', 'POST', {
      title: 'Centro de acopio de prueba persistente en Manta',
      issuer_name: 'Red comunitaria de prueba',
      origin_kind: 'post_x',
      province: 'Manabí',
      canton: 'Manta',
      address_summary: 'Centro comunitario en Manta, contacto 0991234567 para confirmar.',
      items_summary: 'Agua y alimentos no perecibles',
      source_url: 'https://example.org/fuente-persistente',
      actor_role: 'reporter',
      requested_tier: 4,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const source = created.body.source as Record<string, any>;
    const code = String(source.code || '');
    assert.ok(code, 'la fuente debe tener código');
    assert.equal(source.verification_status, 'cuarentena_no_verificada');
    assert.ok(
      (source.redacted_flags as string[]).includes('telefono_oculto'),
      'la fuente debe registrar el flag de teléfono redactado'
    );
    assert.ok(
      !String(source.address_summary).includes('0991234567'),
      'el teléfono no debe quedar en texto plano'
    );
    assert.equal((source.audit_history as unknown[]).length, 1);

    assert.ok(fs.existsSync(snapshotPath), 'debe existir sources.json');
    const snapshotAfterCreate = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    assert.equal(snapshotAfterCreate.version, 1);
    assert.equal(snapshotAfterCreate.data.initialized, true);
    const savedCreated = (snapshotAfterCreate.data.sources as Array<Record<string, any>>).find(
      (item) => item.code === code
    );
    assert.ok(savedCreated, 'la fuente creada debe estar en el snapshot');
    assert.ok(
      (savedCreated.redacted_flags as string[]).includes('telefono_oculto'),
      'los flags de redacción deben estar en el snapshot'
    );
    assert.equal((savedCreated.audit_history as unknown[]).length, 1);

    // Un rechazo por rol no autorizado no debe reescribir el snapshot.
    const rejected = await request(`/api/v1/sources/${code}/review`, 'PATCH', {
      action: 'approve',
      actor_role: 'public',
      reason: 'Intento de revisión no autorizado en prueba.',
      new_tier: 3,
    });
    assert.equal(rejected.status, 401, JSON.stringify(rejected.body));
    const snapshotAfterRejected = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    assert.deepEqual(
      snapshotAfterRejected.data,
      snapshotAfterCreate.data,
      'un rechazo no debe modificar el snapshot'
    );

    const reviewed = await request(`/api/v1/sources/${code}/review`, 'PATCH', {
      action: 'approve',
      actor_role: 'coordinator',
      reason: 'Validación documental verificada en la prueba de persistencia.',
      new_tier: 3,
    });
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
    const reviewedSource = reviewed.body.source as Record<string, any>;
    assert.equal(reviewedSource.verification_status, 'verificada');
    assert.equal(reviewedSource.trust_tier, 3);
    assert.equal(reviewedSource.trust_weight, 60);
    assert.equal(reviewedSource.verified_by_role, 'coordinator');
    assert.equal((reviewedSource.audit_history as unknown[]).length, 2);
    assert.equal(reviewedSource.audit_history[0].prev_status, 'cuarentena_no_verificada');
    assert.equal(reviewedSource.audit_history[0].next_status, 'verificada');

    const snapshotAfterReview = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const savedReviewed = (snapshotAfterReview.data.sources as Array<Record<string, any>>).find(
      (item) => item.code === code
    );
    assert.ok(savedReviewed, 'la fuente revisada debe seguir en el snapshot');
    assert.equal(savedReviewed.verification_status, 'verificada');
    assert.equal(savedReviewed.trust_tier, 3);
    assert.equal((savedReviewed.audit_history as unknown[]).length, 2);
    assert.ok((savedReviewed.redacted_flags as string[]).includes('telefono_oculto'));

    const beforeRestart = await request('/api/v1/sources', 'GET');
    assert.equal(beforeRestart.status, 200);
    const totalBeforeRestart = Number(beforeRestart.body.counts?.total || 0);
    assert.equal(totalBeforeRestart, totalBeforeCreate + 1);

    // Reinicio real del servidor con el mismo directorio de persistencia.
    await server.stop();
    server = await startTestServer(env);

    const fetched = await request(`/api/v1/sources/${code}`, 'GET');
    assert.equal(fetched.status, 200, JSON.stringify(fetched.body));
    const restored = fetched.body.source as Record<string, any>;
    assert.equal(restored.code, code);
    assert.equal(restored.verification_status, 'verificada');
    assert.equal(restored.trust_tier, 3);
    assert.equal(restored.trust_weight, 60);
    assert.equal(restored.verified_by_role, 'coordinator');
    assert.equal((restored.audit_history as unknown[]).length, 2);
    assert.equal(restored.audit_history[0].prev_status, 'cuarentena_no_verificada');
    assert.equal(restored.audit_history[0].next_status, 'verificada');
    assert.ok((restored.redacted_flags as string[]).includes('telefono_oculto'));

    const afterRestart = await request('/api/v1/sources', 'GET');
    assert.equal(afterRestart.status, 200);
    assert.equal(Number(afterRestart.body.counts?.total || 0), totalBeforeRestart);
    const codes = (afterRestart.body.sources as Array<Record<string, any>>).map((s) => s.code);
    assert.equal(
      new Set(codes).size,
      codes.length,
      'no debe haber seeds duplicados tras el reinicio'
    );
  } finally {
    if (server) await server.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
