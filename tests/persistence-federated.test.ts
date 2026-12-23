import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

type Body = Record<string, any>;
const API = '/api/v1/federated';
const TERMINAL = 'rejected_terminal_state';

async function setup(env: Record<string, string> = {}, seed?: Body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-persist-federated-'));
  const file = path.join(dir, 'federated_ops.json');
  if (seed) fs.writeFileSync(file, JSON.stringify({ version: 1, saved_at: new Date().toISOString(), data: seed }));
  const fullEnv = { PERSISTENCE_DIR: dir, RECEIPT_SIGNING_KEY: 'clave-estable-de-prueba', ...env };
  let server: StartedServer = await startTestServer(fullEnv);
  let errors = '';
  server.child.stderr?.on('data', (chunk) => (errors += chunk));

  const call = async (method: string, route: string, payload?: Body, role = 'super_admin') => {
    const { res, body } = await jsonFetch(`${server.baseUrl}${API}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...teamHeaders(role) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    return { status: res.status, body: body as Body };
  };

  return {
    dir,
    file,
    errors: () => errors,
    create: (cargo = 'Agua de prueba') =>
      call('POST', '/custody/create', { cargo_summary: cargo, origin_center: 'Centro A', destination_center: 'Centro B' }),
    move: (lotId: string, next_status: string) => call('POST', `/custody/${lotId}/transition`, { next_status }),
    send: (events: Body[], role = 'super_admin') => call('POST', '/deltas/sync', { events }, role),
    state: async () => (await call('GET', '/state')).body,
    saved: () => JSON.parse(fs.readFileSync(file, 'utf8')).data as Body,
    restart: async () => {
      await server.stop();
      server = await startTestServer(fullEnv);
    },
    /** Una carpeta con el nombre del archivo hace fallar el guardado, también si las pruebas corren como root. */
    breakDisk: () => {
      fs.rmSync(file, { force: true });
      fs.mkdirSync(file);
    },
    fixDisk: () => fs.rmdirSync(file),
    close: async () => {
      await server.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const T0 = Date.now();
function event(id: string, entity: string, next_state: string, extra: Body = {}): Body {
  return {
    event_id: id,
    idempotency_key: `key-${id}`,
    origin_node_id: 'nodo-prueba',
    origin_layer: 'cpanel_subnode',
    hlc: { wall_ms: T0, logical: 0, node_id: 'nodo-prueba' },
    entity_type: 'incident',
    entity_id: entity,
    prev_state: 'x',
    next_state,
    actor_role: 'super_admin',
    reason: 'prueba',
    ...extra,
  };
}
const outcomes = (r: { body: Body }) => (r.body.results as Body[]).map((x) => x.outcome);
const stateOf = (s: Body, entity: string) => (s.entity_states as Body[]).find((e) => e.entity_id === entity);

test('una carga en custodia continúa y se cierra después de reiniciar', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const created = await s.create();
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.lot.lot_id;
    const packed = await s.move(id, 'packed');
    assert.equal(packed.status, 200);

    await s.restart();
    assert.deepEqual((await s.state()).custody_lots, [packed.body.lot]);

    const moved = await s.move(id, 'in_transit');
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const { receipts } = moved.body.lot;
    assert.deepEqual(receipts.map((r: Body) => r.seq), [1, 2, 3]);
    assert.equal(receipts[2].prev_hash, receipts[1].receipt_hash);

    assert.equal((await s.move(id, 'arrived_center')).status, 200);
    assert.equal((await s.move(id, 'delivered_verified')).status, 200);
    await s.restart();
    assert.equal((await s.move(id, 'revoked')).status, 422, 'una carga entregada no admite más cambios');
    const reopen = await s.send([event('reabre', id, 'in_transit', { entity_type: 'custody_lot', hlc: { wall_ms: Date.now(), logical: 9, node_id: 'z' } })]);
    assert.deepEqual(outcomes(reopen), [TERMINAL]);
  } finally {
    await s.close();
  }
});

test('los cierres, el orden y los reenvíos se respetan después de reiniciar', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const closed = event('cierra', 'INC-1', 'revoked');
    assert.deepEqual(outcomes(await s.send([closed, event('abre', 'INC-2', 'abierto')])), ['applied', 'applied']);
    await s.restart();

    const late = { hlc: { wall_ms: T0 - 60_000, logical: 0, node_id: 'nodo-prueba' } };
    const after = await s.send([closed, event('reabre', 'INC-1', 'abierto'), event('tarde', 'INC-2', 'otro', late)]);
    assert.deepEqual(outcomes(after), ['duplicate_ignored', TERMINAL, 'rejected_stale_hlc']);

    const state = await s.state();
    assert.equal(stateOf(state, 'INC-1')?.state, 'revoked');
    assert.ok(state.entity_states.every((e: Body) => !('team' in e)), 'la marca interna no sale en la API');
    assert.ok(state.resolution_log.length >= 5, 'el historial se conserva');
  } finally {
    await s.close();
  }
});

test('abrir o avanzar una carga que no se pudo guardar queda sin efecto', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const id = (await s.create()).body.lot.lot_id;
    s.breakDisk();

    const failed = await s.create('Sin guardar');
    assert.equal(failed.status, 503, JSON.stringify(failed.body));
    assert.ok(!('qr_svg' in failed.body));
    assert.equal((await s.move(id, 'revoked')).status, 503);

    const state = await s.state();
    assert.equal(state.custody_lots.length, 1);
    assert.equal(state.custody_lots[0].current_status, 'created');
    assert.equal(state.custody_lots[0].receipts.length, 1);
    assert.equal(stateOf(state, id), undefined, 'el cierre tampoco queda en los estados');

    s.fixDisk();
    assert.equal((await s.move(id, 'packed')).status, 200, 'se puede reintentar');
  } finally {
    await s.close();
  }
});

test('un lote de eventos que no se guardó se puede reenviar sin duplicarlo', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    s.breakDisk();
    const events = [event('e1', 'INC-1', 'revoked')];
    const failed = await s.send(events);
    assert.equal(failed.status, 503, JSON.stringify(failed.body));

    s.fixDisk();
    const retry = await s.send(events);
    assert.equal(retry.status, 200);
    assert.deepEqual(outcomes(retry), ['duplicate_ignored']);
    await s.restart();
    assert.equal(stateOf(await s.state(), 'INC-1')?.state, 'revoked');
  } finally {
    await s.close();
  }
});

test('un envío masivo sin credencial no desplaza lo del equipo', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const mine = event('equipo', 'INC-EQUIPO', 'abierto');
    await s.send([mine]);
    await s.send([event('ajeno', 'INC-EQUIPO', 'modificado')], 'public');

    for (let batch = 0; batch < 102; batch += 1) {
      const events = Array.from({ length: 50 }, (_, i) => event(`p${batch}-${i}`, `PUB-${batch}-${i}`, 'abierto'));
      assert.equal((await s.send(events, 'public')).status, 200);
    }

    const state = await s.state();
    assert.equal(stateOf(state, 'INC-EQUIPO')?.state, 'modificado');
    assert.equal(state.entity_states.length, 2001);
    assert.ok(stateOf(state, 'PUB-101-49'), 'se conserva lo más reciente');
    assert.equal(state.stats.idempotency_keys_cached, 5000);
    assert.deepEqual(outcomes(await s.send([mine])), ['duplicate_ignored']);
  } finally {
    await s.close();
  }
});

test('los textos de un evento se recortan antes de revisar los permisos', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const long = 'x'.repeat(100_000);
    const sent = await s.send([event(long, 'INC-1', long, { idempotency_key: 'k1', reason: 'y'.repeat(5000) })], 'public');
    assert.equal(sent.status, 200);
    assert.deepEqual(outcomes(sent), ['applied']);
    const state = await s.state();
    assert.equal(stateOf(state, 'INC-1')?.state.length, 48);
    assert.equal(state.resolution_log[0].event_id.length, 64);
    assert.ok(JSON.stringify(state).length < 10_000);

    const disguised = await s.send([event('d', 'INC-2', `revoked${' '.repeat(60)}x`)], 'public');
    assert.deepEqual(outcomes(disguised), ['rejected_rbac']);
  } finally {
    await s.close();
  }
});

test('los envíos sin credencial se guardan agrupados', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    await s.send([event('p0', 'PUB-0', 'abierto')], 'public');
    const first = fs.readFileSync(s.file, 'utf8');
    for (let i = 1; i <= 5; i += 1) await s.send([event(`p${i}`, `PUB-${i}`, 'abierto')], 'public');
    assert.equal(fs.readFileSync(s.file, 'utf8'), first, 'no se escribe por cada envío');

    const limit = Date.now() + 13_000;
    while (s.saved().states.length < 6 && Date.now() < limit) await new Promise((r) => setTimeout(r, 200));
    assert.equal(s.saved().states.length, 6, 'todos quedan guardados en unos 10 segundos');
    await s.restart();
    assert.equal((await s.state()).entity_states.length, 6);
  } finally {
    await s.close();
  }
});

test('al arrancar se descartan los registros dañados y las cadenas rotas', { timeout: 60000 }, async () => {
  const source = await setup();
  let data: Body;
  let bad = '';
  try {
    const good = (await source.create('Buena')).body.lot.lot_id;
    await source.move(good, 'packed');
    bad = (await source.create('Rota')).body.lot.lot_id;
    await source.move(bad, 'packed');
    await source.send([event('ok', 'INC-1', 'revoked'), event('mal', 'INC-2', 'revoked'), event('marca', 'INC-3', 'revoked')]);
    data = source.saved();
    data.lots.find((l: Body) => l.lot_id === bad).receipts[1].prev_hash = 'f'.repeat(64);
    data.states.find((e: Body) => e.entity_id === 'INC-2').hlc = null;
    data.states.find((e: Body) => e.entity_id === 'INC-3').is_terminal = false;
    data.states.push(null);
    data.keys.push({ team: true });
    data.log.push('texto');
  } finally {
    await source.close();
  }

  const s = await setup({}, data);
  try {
    const state = await s.state();
    assert.deepEqual(state.custody_lots.map((l: Body) => l.cargo_summary), ['Buena']);
    assert.match(s.errors(), new RegExp(`Cargas: ${bad}`), 'el registro del servidor dice qué carga se descartó');
    assert.deepEqual(state.entity_states.map((e: Body) => e.entity_id), ['INC-1', 'INC-3']);
    const sent = await s.send([event('ok', 'INC-1', 'revoked'), event('reabre', 'INC-3', 'abierto')]);
    assert.deepEqual(outcomes(sent), ['duplicate_ignored', TERMINAL], 'un cierre con la marca dañada sigue cerrado');
  } finally {
    await s.close();
  }
});

test('con la persistencia desactivada funciona sin escribir archivos', { timeout: 60000 }, async () => {
  const s = await setup({ PERSISTENCE_DISABLED: '1' });
  try {
    const created = await s.create();
    assert.equal(created.status, 201);
    assert.equal((await s.move(created.body.lot.lot_id, 'packed')).status, 200);
    assert.equal((await s.send([event('p', 'PUB', 'abierto')], 'public')).status, 200);
    assert.deepEqual(fs.readdirSync(s.dir), []);
  } finally {
    await s.close();
  }
});
