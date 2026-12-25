import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  bytesToDigits, checksum, digitsToBytes, MAX_DIGITS, parsePacket, sealRequest, type RelayRequest,
} from '../src/lib/relayPacket.ts';
import { LOPDP_CONSENT_VERSION, LOPDP_CONSENT_VERSIONS } from '../src/types/consent.ts';
import { TEST_ADMIN_TOKEN, curatorTokenHeader, jsonFetch, startTestServer, type StartedServer } from './helpers.ts';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const KEY = 'llave-inventada-de-relevo-para-pruebas-1';
const OLD_KEY = 'llave-inventada-de-relevo-para-pruebas-0';

/** Lo que guarda el teléfono sin señal. Todo inventado. */
const request = (key: string, changes: Partial<RelayRequest> = {}): RelayRequest => ({
  topic: 'agua_comida', province: 'Manabí', place: 'Junto a la iglesia inventada', details: 'Somos 6, hay un bebé y una señora de 80 años.',
  phone: '0990000111', latitude: null, longitude: null, idempotency_key: key,
  lopdp_consent_accepted: true, lopdp_consent_version: LOPDP_CONSENT_VERSION,
  written_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), photos: [], ...changes,
});

describe('relevo: el código que viaja en el QR', () => {
  it('convierte bytes en números y de vuelta, con cualquier largo', () => {
    for (let n = 0; n <= 40; n++) {
      for (const fill of [0, 255, 7]) {
        const bytes = new Uint8Array(n).fill(fill);
        const digits = bytesToDigits(bytes);
        assert.match(digits, /^\d*$/);
        assert.deepEqual(digitsToBytes(digits), bytes);
      }
    }
  });

  it('rechaza números que no salieron de aquí', () => {
    for (const bad of ['1', '12a', '999', '99999999999999999', '-12', ' 012']) assert.equal(digitsToBytes(bad), null, bad);
  });
});

describe('relevo: pedidos que trae otra persona', { timeout: 60000 }, () => {
  let server: StartedServer;
  let dir: string;
  let serverKey: string;
  const start = (env: Record<string, string> = { RELAY_PRIVATE_KEY: KEY }) => startTestServer({ UPLOADS_DIR: dir, ...env });
  const post = (route: string, body: unknown) =>
    jsonFetch(`${server.baseUrl}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const deliver = (packet: unknown) => post('/api/v1/relevo', { packet });
  const direct = (r: RelayRequest & { tracking_hash?: string }) => post('/api/v1/quick-reports', { kind: 'ayuda', ...r });
  const inbox = async () => (await jsonFetch(`${server.baseUrl}/api/v1/quick-reports`, { headers: curatorTokenHeader(TEST_ADMIN_TOKEN) })).body.reports as Array<Record<string, any>>;
  const stored = async (key: string) => (await inbox()).filter((r) => r.idempotency_key === key);
  const readKey = async () => String((await jsonFetch(`${server.baseUrl}/api/v1/relevo`)).body.key);

  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayudaec-relevo-'));
    server = await start();
    serverKey = await readKey();
  });
  after(async () => {
    await server?.stop();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('llega igual que un pedido directo, con la hora en que se escribió', async () => {
    const r = request('igual', { latitude: -0.95123, longitude: -80.72987, photos: [PNG, PNG] });
    const { res, body } = await deliver((await sealRequest(serverKey, r)).packet);
    assert.equal(res.status, 200);
    assert.deepEqual(body, { delivered: true }, 'quien lo lleva no recibe el código del pedido');
    const [saved, ...others] = await stored('igual');
    assert.equal(others.length, 0);
    assert.match(saved.id, /^AY-/);
    assert.equal(saved.kind, 'ayuda');
    assert.equal(saved.status, 'nuevo');
    for (const k of ['topic', 'province', 'place', 'details', 'phone', 'latitude', 'longitude'] as const) assert.equal(saved[k], r[k], k);
    assert.ok(Math.abs(Date.parse(saved.written_at) - Date.parse(r.written_at)) < 1000);
    assert.ok(saved.consent?.version, 'conserva la constancia de privacidad');
    assert.equal(saved.photos.length, 0);
    assert.equal(saved.relayed.photos, 2, 'el equipo sabe que faltan 2 fotos');
    assert.equal(saved.relayed.cut, false);
  });

  it('conserva la versión del aviso que la persona aceptó, aunque después salga otra', async () => {
    const older = LOPDP_CONSENT_VERSIONS[1];
    const cases = [
      ['aviso-de-hoy', {}, LOPDP_CONSENT_VERSION],
      ['aviso-anterior', { lopdp_consent_version: older }, older],
      ['aviso-sin-version', { lopdp_consent_version: undefined }, 'desconocida'],
      ['aviso-inventado', { lopdp_consent_version: 'lopdp-ec-2099.1' }, 'desconocida'],
      ['aviso-sin-aceptar', { lopdp_consent_accepted: false }, undefined],
    ] as const;
    for (const [key, changes, version] of cases) {
      const r = request(key, changes);
      assert.equal((await deliver((await sealRequest(serverKey, r)).packet)).res.status, 200, key);
      assert.equal((await stored(key))[0].consent?.version, version, key);
      // El teléfono original confirma después el mismo pedido: la constancia no cambia.
      await direct(r);
      const [saved, ...others] = await stored(key);
      assert.equal(others.length, 0, key);
      assert.equal(saved.consent?.version, version, key);
    }
  });

  it('quien lo lleva no puede leerlo', async () => {
    const r = request('secreto');
    const { packet } = await sealRequest(serverKey, r);
    const bytes = Buffer.from(digitsToBytes(packet)!);
    for (const secret of [r.phone, 'iglesia', 'bebé', 'secreto', 'Manab']) assert.equal(bytes.includes(Buffer.from(secret)), false, secret);
    const again = await sealRequest(serverKey, r);
    assert.notEqual(again.packet, packet, 'cada código usa una llave de un solo uso');
    assert.equal((await parsePacket(again.packet))!.tag, (await parsePacket(packet))!.tag, 'pero se reconoce que es el mismo pedido');
  });

  it('un código alterado o incompleto se rechaza y no guarda nada', async () => {
    const before = (await inbox()).length;
    const { packet } = await sealRequest(serverKey, request('alterado'));
    const bytes = digitsToBytes(packet)!;
    const forge = async (at: number) => {
      const body = bytes.slice(0, -4);
      body[at] ^= 1;
      return bytesToDigits(new Uint8Array([...body, ...await checksum(body)]));
    };
    const other = packet[30] === '1' ? '2' : '1';
    const bad: unknown[] = [
      packet.slice(0, -17), packet.slice(0, 30) + other + packet.slice(31), '', '123', null, 5, '9'.repeat(MAX_DIGITS + 1),
      await forge(6), await forge(20), await forge(60), await forge(bytes.length - 6),
    ];
    for (const packet of bad) {
      const { res, body } = await deliver(packet);
      assert.equal(res.status, 422, String(packet).slice(0, 40));
      assert.equal(typeof body.error, 'string');
    }
    assert.equal((await inbox()).length, before);
  });

  it('aplica las mismas reglas que un pedido normal', async () => {
    const { res, body } = await deliver((await sealRequest(serverKey, request('sin-telefono', { phone: '' }))).packet);
    assert.equal(res.status, 422);
    assert.match(String(body.error), /teléfono/);
    assert.equal((await stored('sin-telefono')).length, 0);
  });

  it('llevarlo dos veces, o entre dos personas a la vez, crea uno solo', async () => {
    const r = request('repetido');
    const [one, two] = [await sealRequest(serverKey, r), await sealRequest(serverKey, r)];
    const answers = await Promise.all([deliver(one.packet), deliver(two.packet), deliver(one.packet)]);
    for (const { res } of answers) assert.equal(res.status, 200);
    assert.equal((await deliver(two.packet)).res.status, 200);
    assert.equal((await stored('repetido')).length, 1);
  });

  it('si después llega el teléfono original, completa las fotos y el texto sin crear otro', async () => {
    const long = `Empieza aquí. ${'Necesitamos agua para varias familias. '.repeat(25)}Termina aquí.`.slice(0, 1000);
    const r = request('completar', { details: long, photos: [PNG] });
    const sealed = await sealRequest(serverKey, r);
    assert.equal(sealed.cut, true);
    assert.equal((await deliver(sealed.packet)).res.status, 200);
    const [short] = await stored('completar');
    assert.equal(short.relayed.cut, true);
    assert.ok(short.details.startsWith('Empieza aquí.') && short.details.length < long.length);

    const original = await direct(r);
    assert.deepEqual(original.body, { id: short.id, photos_saved: 1 });
    const check = async () => {
      const [full, ...others] = await stored('completar');
      assert.equal(others.length, 0);
      assert.equal(full.details, long.trim());
      assert.equal(full.photos.length, 1);
      assert.equal(full.relayed, undefined);
      assert.equal(full.history.at(-1).action, 'completado');
    };
    await check();
    // Otra persona que lo llevaba llega tarde: no debe recortar lo que ya está completo.
    assert.equal((await deliver(sealed.packet)).res.status, 200);
    await check();
  });

  it('al llegar el teléfono original, la persona ya puede consultar su pedido con su clave', async () => {
    const tracking_key = '0123456789abcdef'.repeat(2);
    const r = { ...request('consultar'), tracking_hash: crypto.createHash('sha256').update(tracking_key).digest('hex') };
    assert.equal((await deliver((await sealRequest(serverKey, r)).packet)).res.status, 200);
    const [{ id }] = await stored('consultar');
    const status = () => post('/api/v1/quick-reports/status', { id, tracking_key });
    assert.equal((await status()).res.status, 404, 'la clave no viaja en el código');
    // Lo repite porque se cortó la respuesta.
    for (let i = 0; i < 2; i++) assert.deepEqual((await direct(r)).body, { id, photos_saved: 0, tracking_enabled: true });
    assert.equal((await status()).body.status, 'nuevo');
    assert.equal(JSON.stringify(await inbox()).includes(r.tracking_hash), false, 'el equipo no ve la huella de la clave');
  });

  it('si el original y el relevo llegan a la vez, no se pierden las fotos', async () => {
    for (let i = 0; i < 6; i++) {
      const r = request(`a-la-vez-${i}`, { photos: [PNG] });
      const { packet } = await sealRequest(serverKey, r);
      const sends = [() => deliver(packet), () => direct(r)];
      await Promise.all((i % 2 ? sends.reverse() : sends).map((send) => send()));
      const [saved, ...others] = await stored(`a-la-vez-${i}`);
      assert.equal(others.length, 0);
      assert.equal(saved.photos.length, 1);
      assert.equal(saved.relayed, undefined);
    }
  });

  it('si las fotos llegan y no se pueden guardar, el equipo sigue viendo cuántas faltan', async () => {
    // Con principio, datos y final: el servidor rechaza una foto incompleta
    const jpeg = Buffer.alloc(900_000, 1);
    jpeg.set([0xff, 0xd8, 0xff, 0xda, 0, 2]);
    jpeg.set([0xff, 0xd9], jpeg.length - 2);
    const photo = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    const r = request('sin-espacio', { details: 'Necesitamos agua para varias familias. '.repeat(25).trim(), photos: [photo, photo] });
    const { packet, cut } = await sealRequest(serverKey, r);
    assert.equal(cut, true);
    await server.stop();
    server = await start({ RELAY_PRIVATE_KEY: KEY, UPLOADS_MAX_MB: '1' });
    assert.equal((await deliver(packet)).res.status, 200);

    // Llega el teléfono original, y repite porque se cortó la respuesta. Otra persona lo trae tarde.
    for (const send of [() => direct(r), () => direct(r), () => deliver(packet)]) {
      assert.equal((await send()).res.status, 200);
      const [saved, ...others] = await stored('sin-espacio');
      assert.equal(others.length, 0);
      assert.equal(saved.details, r.details, 'el texto sí se completa');
      assert.equal(saved.photos.length, 0);
      assert.equal(saved.relayed?.photos, 2, 'el equipo sabe que faltan 2 fotos');
      assert.equal(saved.relayed.cut, false);
      assert.equal(saved.relayed.lost, true, 'y que el teléfono ya no las volverá a enviar');
      assert.deepEqual(saved.history.map((h: { action: string }) => h.action), ['completado_sin_fotos']);
    }

    // Si se repite cuando ya hay espacio, se guardan y el aviso se quita.
    await server.stop();
    server = await start();
    assert.equal((await direct(r)).body.photos_saved, 2);
    const [full] = await stored('sin-espacio');
    assert.equal(full.photos.length, 2);
    assert.equal(full.relayed, undefined);
    assert.equal(full.history.at(-1).action, 'completado');
  });

  it('no revive un pedido que la persona pidió borrar, llegue por donde llegue', async () => {
    const admin = { headers: { 'Content-Type': 'application/json', ...curatorTokenHeader(TEST_ADMIN_TOKEN) } };
    const team = async (id: string, method: string, body?: string) =>
      (await fetch(`${server.baseUrl}/api/v1/quick-reports/${id}`, { method, ...admin, body })).status;
    const archive = async (id: string) => assert.equal(await team(id, 'PATCH', JSON.stringify({ archived: true })), 200);
    const erase = async (id: string) => assert.equal(await team(id, 'DELETE'), 204);
    // Uno entró por el relevo y el otro directo. Los dos se borran, y otra persona todavía los lleva.
    const [byRelay, byPhone] = [request('borrado-relevo', { photos: [PNG] }), request('borrado-directo', { photos: [PNG] })];
    const packets = [(await sealRequest(serverKey, byRelay)).packet, (await sealRequest(serverKey, byPhone)).packet];
    assert.equal((await deliver(packets[0])).res.status, 200);
    assert.equal((await direct(byPhone)).res.status, 201);
    const ids = [(await stored('borrado-relevo'))[0].id, (await stored('borrado-directo'))[0].id];
    for (const id of ids) { await archive(id); await erase(id); }

    const photosOf = async (id: string) => (await fs.readdir(path.join(dir, 'photos'))).filter((f) => f.startsWith(id));
    const check = async () => {
      for (const packet of packets) {
        const { res, body } = await deliver(packet);
        assert.equal(res.status, 200);
        assert.deepEqual(body, { delivered: true }, 'quien lo lleva deja de reintentar');
      }
      assert.deepEqual((await direct(byRelay)).body, { id: ids[0] }, 'el teléfono original recibe su código');
      for (const key of ['borrado-relevo', 'borrado-directo']) assert.equal((await stored(key)).length, 0, key);
      for (const id of ids) assert.deepEqual(await photosOf(id), [], 'tampoco quedan sus fotos');
    };
    await check();
    await server.stop();
    server = await start();
    await check();

    // El teléfono original manda las fotos justo cuando el equipo lo borra.
    for (let i = 0; i < 12; i++) {
      const r = request(`borrado-a-la-vez-${i}`, { photos: [PNG, PNG, PNG] });
      await deliver((await sealRequest(serverKey, r)).packet);
      ids[i] = (await stored(r.idempotency_key))[0].id;
      await archive(ids[i]);
      await Promise.all(i % 2 ? [direct(r), erase(ids[i])] : [erase(ids[i]), direct(r)]);
      assert.equal((await stored(r.idempotency_key)).length, 0);
      assert.deepEqual(await photosOf(ids[i]), []);
    }
  });

  it('un pedido con textos muy largos cabe en un QR fácil de leer', async () => {
    const { packet, cut } = await sealRequest(serverKey, request('largo', { place: 'ñ'.repeat(220), details: '"á😀'.repeat(250), phone: '+593 99 000 0111' }));
    assert.equal(cut, true);
    assert.ok(packet.length <= MAX_DIGITS, `${packet.length} números`);
    assert.equal((await deliver(packet)).res.status, 200);
    assert.equal((await stored('largo'))[0].place, 'ñ'.repeat(220));
  });

  it('un pedido que salió de un borrador cabe con su clave larga, y no se duplica', async () => {
    const key = `borrador-${'a1'.repeat(32)}`;
    const r = request(key, { place: 'ñ'.repeat(220), details: 'Somos varias familias. '.repeat(43), phone: '+593 99 000 0111', latitude: -0.95123, longitude: -80.72987 });
    const { packet, cut } = await sealRequest(serverKey, r);
    assert.ok(packet.length <= MAX_DIGITS, `${packet.length} números`);
    assert.equal(cut, true, 'solo se recorta el detalle');
    assert.equal((await deliver(packet)).res.status, 200);
    const [brought] = await stored(key);
    for (const k of ['place', 'phone', 'latitude', 'longitude'] as const) assert.equal(brought[k], r[k], k);
    assert.equal(brought.consent?.version, LOPDP_CONSENT_VERSION);
    assert.ok(brought.details.length > 50, `del detalle llegan ${brought.details.length} letras`);

    assert.equal((await direct(r)).body.id, brought.id);
    const [full, ...others] = await stored(key);
    assert.equal(others.length, 0);
    assert.equal(full.details, r.details.trim());
  });

  it('al cambiar la llave, lo que ya iba en camino se puede abrir con la anterior', async () => {
    const onTheWay = await sealRequest(serverKey, request('en-camino'));
    await server.stop();
    server = await start({ RELAY_PRIVATE_KEY: OLD_KEY });
    assert.equal((await deliver(onTheWay.packet)).res.status, 422, 'sin la llave anterior no se abre');
    await server.stop();
    server = await start({ RELAY_PRIVATE_KEY: OLD_KEY, RELAY_PRIVATE_KEY_ANTERIOR: KEY });
    assert.notEqual(await readKey(), serverKey);
    assert.equal((await deliver(onTheWay.packet)).res.status, 200);
    assert.equal((await stored('en-camino')).length, 1);
  });

  it('sin la variable, la función está apagada', async () => {
    const { packet } = await sealRequest(serverKey, request('apagado'));
    for (const RELAY_PRIVATE_KEY of ['', 'corta']) {
      await server.stop();
      server = await start({ RELAY_PRIVATE_KEY });
      assert.equal((await jsonFetch(`${server.baseUrl}/api/v1/relevo`)).body.key, null);
      assert.equal((await deliver(packet)).res.status, 503, 'se puede reintentar: no se pierde');
    }
    assert.equal((await stored('apagado')).length, 0);
  });
});
