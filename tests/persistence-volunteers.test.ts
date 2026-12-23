import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

const RECEIPT_SIGNING_KEY = 'test-receipt-signing-key-volunteers';
const LOPDP_HMAC_KEY = 'test-lopdp-hmac-key-volunteers';
const VOLUNTEER_CONTACT = 'ana.persistencia@example.org';

test('persiste voluntarios, actividades, cadena de recibos y tareas al reiniciar', { timeout: 90000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-persist-vol-'));
  const env = { PERSISTENCE_DIR: dataDir, RECEIPT_SIGNING_KEY, LOPDP_HMAC_KEY };
  let server: StartedServer | null = await startTestServer(env);

  try {
    const request = async (
      method: string,
      route: string,
      payload?: Record<string, unknown>
    ) => {
      const { res, body } = await jsonFetch(`${server!.baseUrl}${route}`, {
        method,
        headers: payload ? { 'Content-Type': 'application/json', ...teamHeaders(payload.actor_role) } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      return { status: res.status, body: body as Record<string, any> };
    };

    const get = async (route: string) => {
      const result = await request('GET', route);
      assert.equal(result.status, 200, `${route} respondió ${result.status}`);
      return result.body;
    };

    // 1. Registro de voluntario por la API pública.
    const volunteerRes = await request('POST', '/api/v1/volunteers', {
      full_name: 'Ana Prueba Persistente',
      province: 'Manabí',
      canton: 'Manta',
      skills: ['logistica', 'soporte_ti'],
      availability: 'inmediata',
      organization: 'Prueba de persistencia',
      private_contact: VOLUNTEER_CONTACT,
      idempotency_key: 'vol-persist-1',
    });
    assert.equal(volunteerRes.status, 201, JSON.stringify(volunteerRes.body));
    const volunteerCode = String(volunteerRes.body.volunteer?.code || '');
    assert.ok(volunteerCode, 'el voluntario debe tener código');

    // Nadie la ve hasta que el equipo la aprueba
    const listed = async () => (await get('/api/v1/volunteers')).volunteers as unknown[];
    assert.equal((await listed()).length, 0, 'una inscripción sin revisar no es pública');
    const review = (status: string, actor_role?: string) =>
      request('PATCH', `/api/v1/volunteers/${volunteerRes.body.volunteer.id}/review`, { status, actor_role });
    assert.equal((await review('aprobado')).status, 401);
    assert.equal((await review('cualquiera', 'coordinator')).status, 422);
    assert.equal((await review('aprobado', 'coordinator')).status, 200);
    assert.equal((await listed()).length, 1);
    assert.equal((await review('rechazado', 'coordinator')).status, 200);
    assert.equal((await listed()).length, 0);
    assert.equal((await review('aprobado', 'coordinator')).status, 200);

    // 2. Registro de actividad por la API pública.
    const activityRes = await request('POST', '/api/v1/volunteers/activities', {
      volunteer_code: volunteerCode,
      province: 'Manabí',
      category: 'entrega_insumos',
      summary: 'Entrega de agua y alimentos en el centro de prueba persistente.',
      hours: 2,
      worker_kind: 'humano_en_sitio',
      source_mode: 'online',
      client_created_at: '2026-12-22T15:00:00.000Z',
      idempotency_key: 'act-persist-1',
    });
    assert.equal(activityRes.status, 201, JSON.stringify(activityRes.body));
    const activity = activityRes.body.activity as Record<string, any>;
    const activityId = String(activity?.id || '');
    const activityFolio = String(activity?.folio || '');
    assert.ok(activityId && activityFolio, 'la actividad debe tener id y folio');
    const early = await get(`/api/v1/volunteers/activities/${activityFolio}/receipt`);
    assert.equal(early.activity.summary, '', 'el recibo público no muestra texto sin validar');
    assert.equal(activity.chain_index, 1);

    // 3. Verificación de la actividad.
    const verifyRes = await request(
      'PATCH',
      `/api/v1/volunteers/activities/${encodeURIComponent(activityId)}/verify`,
      {
        actor_role: 'coordinator',
        status: 'verificado',
        note: 'Verificado en prueba de persistencia',
      }
    );
    assert.equal(verifyRes.status, 200, JSON.stringify(verifyRes.body));
    assert.equal(verifyRes.body.activity?.status, 'verificado');

    // 4. Fuente en cuarentena para habilitar una tarea de trabajador voluntario.
    const sourceRes = await request('POST', '/api/v1/sources', {
      title: 'Fuente ciudadana de prueba persistente voluntarios',
      issuer_name: 'Vecinos de Manta',
      origin_kind: 'post_x',
      province: 'Manabí',
      canton: 'Manta',
      address_summary: 'Calle Prueba Persistente 742, sector Los Esteros de Manta',
      items_summary: 'Agua y alimentos',
      actor_role: 'public',
    });
    assert.equal(sourceRes.status, 201, JSON.stringify(sourceRes.body));
    assert.equal(sourceRes.body.source?.verification_status, 'cuarentena_no_verificada');
    const sourceCode = String(sourceRes.body.source?.code || '');
    assert.ok(sourceCode, 'la fuente debe tener código');

    const taskId = `TASK-SRC-${sourceCode}`;
    const tasksBefore = await get('/api/v1/volunteers/worker-tasks');
    assert.ok(
      (tasksBefore.tasks as Array<Record<string, any>>).some((task) => task.task_id === taskId),
      'la tarea derivada de la fuente en cuarentena debe aparecer'
    );

    const claimRes = await request(
      'POST',
      `/api/v1/volunteers/worker-tasks/${encodeURIComponent(taskId)}/claim`,
      { volunteer_code: volunteerCode, actor_role: 'coordinator' }
    );
    assert.equal(claimRes.status, 200, JSON.stringify(claimRes.body));
    assert.equal(claimRes.body.task?.status, 'asignada');
    assert.equal(claimRes.body.task?.claimed_by_code, volunteerCode.toUpperCase());

    const submitRes = await request(
      'POST',
      `/api/v1/volunteers/worker-tasks/${encodeURIComponent(taskId)}/submit`,
      {
        volunteer_code: volunteerCode,
        actor_role: 'coordinator',
        worker_kind: 'pc_cliente',
        finding_summary: 'Confirmo que el punto frente al parque central recibe agua y alimentos.',
        idempotency_key: 'task-submit-persist-1',
      }
    );
    assert.equal(submitRes.status, 201, JSON.stringify(submitRes.body));
    const submittedFolio = String(submitRes.body.activity?.folio || '');
    assert.ok(submittedFolio, 'el envío de tarea debe generar un recibo');
    assert.equal(submitRes.body.task?.status, 'enviada_revision');

    const snapshotFile = path.join(dataDir, 'volunteers.json');
    assert.ok(fs.existsSync(snapshotFile), 'debe existir volunteers.json');

    const snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8')) as Record<string, any>;
    assert.equal(snapshot.version, 1);
    assert.ok(
      (snapshot.data?.volunteers as Array<Record<string, any>>).some(
        (item) => item.code === volunteerCode
      ),
      'el snapshot debe incluir al voluntario'
    );
    assert.equal((snapshot.data?.activities as Array<Record<string, any>>).length, 2);
    assert.ok(
      (snapshot.data?.worker_tasks as Array<[string, Record<string, any>]>).some(
        ([id, state]) =>
          id === taskId &&
          state.status === 'enviada_revision' &&
          state.submitted_folio === submittedFolio &&
          state.claimed_by_code === volunteerCode.toUpperCase()
      ),
      'el snapshot debe incluir el estado de la tarea'
    );
    assert.equal(
      JSON.stringify(snapshot).includes(RECEIPT_SIGNING_KEY),
      false,
      'el snapshot no debe contener la clave de firma'
    );
    assert.equal(
      JSON.stringify(snapshot).includes(VOLUNTEER_CONTACT),
      false,
      'el snapshot no debe contener el contacto privado en claro'
    );
    assert.ok(
      String(snapshot.data?.volunteers?.[0]?.private_contact || '').startsWith('enc:v1:'),
      'el contacto privado debe guardarse cifrado en el snapshot'
    );

    // Reinicio real con el mismo directorio. Agregamos un duplicado y un registro
    // inválido al snapshot para comprobar la validación de forma y la deduplicación.
    await server.stop();
    snapshot.data.volunteers.push(
      { ...snapshot.data.volunteers[0] },
      { id: 99, code: 'REGISTRO-INVALIDO' }
    );
    fs.writeFileSync(snapshotFile, JSON.stringify(snapshot), 'utf8');
    server = await startTestServer(env);

    const volunteers = await get('/api/v1/volunteers');
    const volunteerItems = volunteers.volunteers as Array<Record<string, any>>;
    assert.equal(
      volunteerItems.filter((item) => item.code === volunteerCode).length,
      1,
      'el voluntario no debe duplicarse tras hidratar'
    );
    assert.equal(volunteerItems.length, 1, 'los registros inválidos del snapshot deben ignorarse');
    const persistedVolunteer = volunteerItems[0];
    assert.equal(persistedVolunteer.verified_hours, 2);
    assert.equal(persistedVolunteer.activities_count, 2);

    // La segunda sigue sin validar: solo la ve el equipo.
    const { body: activities } = await jsonFetch(
      `${server.baseUrl}/api/v1/volunteers/activities?volunteer_code=${encodeURIComponent(volunteerCode)}`,
      { headers: teamHeaders('coordinator') }
    );
    const activityItems = activities.activities as Array<Record<string, any>>;
    assert.equal(activityItems.length, 2);
    const persistedActivity = activityItems.find((item) => item.folio === activityFolio);
    assert.equal(persistedActivity?.status, 'verificado');
    assert.equal(persistedActivity?.verified_by_role, 'coordinator');
    assert.equal(persistedActivity?.verified_note, 'Verificado en prueba de persistencia');
    assert.ok(activityItems.some((item) => item.folio === submittedFolio));

    const chain = await get('/api/v1/volunteers/chain/verify');
    assert.equal(chain.valid, true, JSON.stringify(chain));
    assert.equal(chain.total_records, 2);
    assert.equal(chain.broken_at_folio, null);

    for (const folio of [activityFolio, submittedFolio]) {
      const receipt = await get(
        `/api/v1/volunteers/activities/${encodeURIComponent(folio)}/receipt`
      );
      assert.equal(receipt.chain_verified, true, `recibo ${folio} debe verificar cadena`);
      assert.equal(receipt.hmac_verified, true, `recibo ${folio} debe verificar HMAC`);
    }
  } finally {
    if (server) await server.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
