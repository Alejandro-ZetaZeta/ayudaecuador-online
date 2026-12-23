import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

test('persiste solicitudes de entidad y cadena de auditoría al reiniciar', { timeout: 90000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-persist-gov-'));
  const env = { PERSISTENCE_DIR: dataDir };
  let server: StartedServer | null = await startTestServer(env);

  try {
    const request = async (
      method: string,
      route: string,
      payload?: Record<string, unknown>
    ) => {
      const { res, body } = await jsonFetch(`${server!.baseUrl}${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...teamHeaders(method === 'GET' ? 'super_admin' : payload?.actor_role) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      return { status: res.status, body: body as Record<string, any> };
    };

    const privateContact = 'contacto-privado@example.org';
    const created = await request('POST', '/api/v1/governance/entities', {
      name: 'Fundación Prueba Persistente',
      sector: 'ong',
      ruc_or_id: '1792345678001',
      province: 'Pichincha',
      canton: 'Quito',
      address_line: 'Av. Prueba 123',
      latitude: -0.22,
      longitude: -78.51,
      representative_name: 'María Representante',
      private_contact: privateContact,
      idempotency_key: 'persist-gov-test-1',
      documents: [
        {
          doc_type: 'ruc',
          file_name: 'ruc.pdf',
          mime_type: 'application/pdf',
          size_bytes: 1234,
          sha256: 'a'.repeat(64),
        },
      ],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const entityId = String(created.body.entity?.id || '');
    const entityCode = String(created.body.entity?.code || '');
    assert.ok(entityId && entityCode, 'la solicitud debe tener id y código');
    assert.equal(created.body.entity?.status, 'pendiente');

    const verified = await request('PATCH', `/api/v1/governance/entities/${entityId}/status`, {
      actor_role: 'super_admin',
      actor_label: 'Super Admin Prueba',
      status: 'verificado',
      note: 'Verificada en prueba de persistencia',
    });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.entity?.status, 'verificado');

    const assigned = await request(
      'POST',
      `/api/v1/governance/entities/${entityId}/assign-manager`,
      {
        actor_role: 'super_admin',
        actor_label: 'Super Admin Prueba',
        manager_label: 'Carlos Gestor',
      }
    );
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    const managerCode = String(assigned.body.entity?.assigned_manager_code || '');
    assert.ok(managerCode, 'la entidad debe tener gestor asignado');

    const snapshotPath = path.join(dataDir, 'governance.json');
    assert.ok(fs.existsSync(snapshotPath), 'debe existir governance.json');

    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8')) as Record<string, any>;
    assert.equal(snapshot.version, 1, 'el snapshot debe usar la versión 1');
    assert.ok(Array.isArray(snapshot.data?.audit_log), 'audit_log debe ser un arreglo');
    assert.ok(Array.isArray(snapshot.data?.entity_applications), 'entity_applications debe ser un arreglo');
    assert.equal(snapshot.data.audit_log.length, 3, 'deben existir tres entradas de auditoría');
    assert.equal(snapshot.data.entity_applications.length, 1);
    assert.ok(
      typeof snapshot.data.entity_applications[0].private_contact_enc === 'string' &&
        snapshot.data.entity_applications[0].private_contact_enc.length > 0,
      'se guarda el contacto privado cifrado'
    );
    const rawSnapshot = JSON.stringify(snapshot);
    assert.ok(!rawSnapshot.includes(privateContact), 'el contacto privado no debe guardarse en claro');
    assert.ok(!rawSnapshot.includes('ENC_KEY'), 'no se debe persistir la clave de cifrado');

    const auditBefore = await request('GET', `/api/v1/audit?target_id=${encodeURIComponent(entityCode)}&limit=200`);
    assert.equal(auditBefore.status, 200, JSON.stringify(auditBefore.body));
    const auditCountBefore = Number(auditBefore.body.chain?.total || 0);
    assert.equal(auditCountBefore, 3, 'la cadena debe reportar tres entradas');
    assert.equal(auditBefore.body.chain?.valid, true, 'la cadena debe ser válida antes del reinicio');
    const headHashBefore = String(auditBefore.body.chain?.head_hash || '');
    assert.ok(headHashBefore && headHashBefore !== 'GENESIS', 'debe existir head_hash');
    const entriesBefore = auditBefore.body.entries as Array<Record<string, any>>;
    assert.equal(entriesBefore.length, 3, 'deben listarse las tres entradas de la entidad');
    const entryHashesBefore = entriesBefore.map((entry) => entry.entry_hash).sort();

    // Reinicio real del servidor con el mismo directorio de persistencia.
    await server.stop();
    server = await startTestServer(env);

    const entitiesAfter = await request('GET', '/api/v1/governance/entities');
    assert.equal(entitiesAfter.status, 200, JSON.stringify(entitiesAfter.body));
    const entityAfter = (entitiesAfter.body.entities as Array<Record<string, any>>).find(
      (item) => item.id === entityId
    );
    assert.ok(entityAfter, 'la solicitud de entidad debe seguir después del reinicio');
    assert.equal(entityAfter!.code, entityCode);
    assert.equal(entityAfter!.name, 'Fundación Prueba Persistente');
    assert.equal(entityAfter!.status, 'verificado');
    assert.equal(entityAfter!.assigned_manager_code, managerCode);
    assert.equal(entityAfter!.reviewed_by_role, 'super_admin');
    assert.equal(entityAfter!.documents?.length, 1, 'los documentos deben conservarse');

    const verifyAfter = await request('GET', '/api/v1/audit/verify');
    assert.equal(verifyAfter.status, 200, JSON.stringify(verifyAfter.body));
    assert.equal(verifyAfter.body.valid, true, 'verifyAuditChain debe ser válido tras hidratar');
    assert.equal(verifyAfter.body.total, 3, 'el total de auditoría debe conservarse');
    assert.equal(verifyAfter.body.head_hash, headHashBefore, 'el head_hash debe ser el mismo tras hidratar');

    const auditAfter = await request('GET', `/api/v1/audit?target_id=${encodeURIComponent(entityCode)}&limit=200`);
    assert.equal(auditAfter.status, 200, JSON.stringify(auditAfter.body));
    const entriesAfter = auditAfter.body.entries as Array<Record<string, any>>;
    assert.deepEqual(
      entriesAfter.map((entry) => entry.entry_hash).sort(),
      entryHashesBefore,
      'las entradas de auditoría deben conservarse con los mismos hashes'
    );

    // Una mutación nueva tras el reinicio debe continuar la cadena sobre el head hidratado.
    const second = await request('POST', '/api/v1/governance/entities', {
      name: 'Cooperativa Prueba Cadena',
      sector: 'privado',
      ruc_or_id: '1792345678002',
      province: 'Azuay',
      canton: 'Cuenca',
      address_line: 'Calle Prueba 456',
      representative_name: 'Luis Representante',
      private_contact: 'segundo-contacto@example.org',
      idempotency_key: 'persist-gov-test-2',
    });
    assert.equal(second.status, 201, JSON.stringify(second.body));

    const verifyFinal = await request('GET', '/api/v1/audit/verify');
    assert.equal(verifyFinal.body.valid, true, 'la cadena debe seguir siendo válida tras nueva mutación');
    assert.equal(verifyFinal.body.total, 4, 'debe añadirse una entrada nueva');

    const auditFinal = await request('GET', '/api/v1/audit?limit=200');
    const newest = (auditFinal.body.entries as Array<Record<string, any>>)[0];
    assert.equal(newest?.prev_hash, headHashBefore, 'la nueva entrada debe enlazar con el head persistido');

    const finalSnapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8')) as Record<string, any>;
    assert.equal(finalSnapshot.data.audit_log.length, 4, 'el snapshot debe reflejar la nueva mutación');
    assert.equal(finalSnapshot.data.entity_applications.length, 2, 'el snapshot debe conservar ambas entidades');
  } finally {
    if (server) await server.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
