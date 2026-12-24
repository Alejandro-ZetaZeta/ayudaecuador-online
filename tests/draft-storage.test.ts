import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { deleteDraft, getDraftInfo, readDraft, writeDraft, type DraftContent, type DraftInfo } from '../src/public/draftStorage';
import { removePending, savePending, sendPending } from '../src/public/pending';
import { cleanupSentDraft, DRAFT_SENT, insertPending, PENDING_CHANGED, pendingSnapshot, readPendingRecord, submitHelpDraft, type SealedPending, type StoredPending } from '../src/public/pendingStorage';
import type { QuickReportKind } from '../src/types/quickReports';
import { memoryDatabase } from './memory-database';

const descriptors = new Map(['indexedDB', 'crypto', 'window', 'XMLHttpRequest', 'navigator'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
const fixed = Date.parse('2026-12-23T12:00:00Z');
const saved_at = new Date(fixed).toISOString();
const draftDatabase = 'ayudaec-borradores';
const photo = 'data:image/jpeg;base64,/9j/2Q==';
const draft = (details = ''): DraftContent => ({ topic: '', province: '', place: '', details, phone: '', at: null, photos: [] });
interface StoredDraft extends DraftInfo { kind: QuickReportKind; sealed: SealedPending }
const rows = (db: ReturnType<typeof memoryDatabase>) => db.rows<StoredDraft>(draftDatabase);

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: fixed });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
});
afterEach(() => {
  mock.restoreAll();
  mock.timers.reset();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function network(beforeReply?: () => Promise<void>) {
  const requests: Record<string, unknown>[] = [];
  Object.defineProperty(globalThis, 'XMLHttpRequest', {
    configurable: true,
    value: class {
      upload = {};
      status = 200;
      responseText = JSON.stringify({ id: 'AE-123', photos_saved: 0 });
      onload?: () => void;
      open() {}
      setRequestHeader() {}
      async send(body: string) {
        requests.push(JSON.parse(body));
        await beforeReply?.();
        this.onload?.();
      }
    },
  });
  return requests;
}

test('guarda una copia incompleta por formulario, con fotos y ubicación, sin datos personales en claro', async () => {
  const db = memoryDatabase();
  assert.equal(await getDraftInfo('ayuda'), null);
  const value: DraftContent = { ...draft('Necesito medicina'), phone: '0991234567', at: { lat: -0.2, lng: -78.5, accuracy: 8 }, photos: [photo, photo, photo] };
  const help = await writeDraft('ayuda', value, null);
  const report = await writeDraft('reporte', draft('Hay agua'), null);
  assert.notEqual(help.token, report.token);
  assert.equal(help.saved_at, saved_at);
  assert.deepEqual(await getDraftInfo('ayuda'), help);
  assert.deepEqual(await readDraft('ayuda', help.token), value);
  assert.deepEqual(await readDraft('reporte', report.token), draft('Hay agua'));
  assert.equal(rows(db).length, 2);
  for (const row of rows(db)) {
    assert.deepEqual(Object.keys(row).sort(), ['kind', 'saved_at', 'sealed', 'token']);
    assert.equal(row.sealed.secretKey.extractable, false);
    assert.equal(JSON.stringify(row).includes('Necesito medicina'), false);
    assert.equal(JSON.stringify(row).includes('0991234567'), false);
    const ciphertext = new TextDecoder().decode(row.sealed.ciphertext);
    assert.equal(ciphertext.includes('0991234567'), false);
    assert.equal(ciphertext.includes(photo), false);
  }
  mock.timers.setTime(fixed + 800 * 86_400_000);
  assert.deepEqual(await getDraftInfo('ayuda'), help);
  assert.deepEqual(await readDraft('ayuda', help.token), value);
});

test('la lista permitida excluye consentimiento, correcciones, entrega y propiedades extra', async () => {
  const db = memoryDatabase();
  const value = {
    ...draft('privado'), consent: true, lopdp_consent_accepted: true, fixes: 'pendiente', idempotency_key: 'envío', sent: { id: 'AE-1' },
    arbitrary: 'no guardar', at: { lat: 0, lng: -78, accuracy: 10, private: 'no guardar' },
  };
  const info = await writeDraft('ayuda', value, null);
  const expected = { ...draft('privado'), at: { lat: 0, lng: -78, accuracy: 10 } };
  assert.deepEqual(await readDraft('ayuda', info.token), expected);
  const row = rows(db)[0];
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.sealed.iv, additionalData: new TextEncoder().encode(JSON.stringify(['borrador', row.kind, row.token, row.saved_at])) }, row.sealed.secretKey, row.sealed.ciphertext);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes)), expected);
});

test('crear y guardar desde dos pestañas no sobrescribe la copia que ganó', async () => {
  const db = memoryDatabase();
  const creates = await Promise.allSettled([writeDraft('ayuda', draft('primero'), null), writeDraft('ayuda', draft('segundo'), null)]);
  assert.equal(creates.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = creates.find((result) => result.status === 'rejected') as PromiseRejectedResult;
  assert.equal(rejected.reason.name, 'ConstraintError');
  const original = (await getDraftInfo('ayuda'))!;
  const saves = await Promise.allSettled([writeDraft('ayuda', draft('tercero'), original.token), writeDraft('ayuda', draft('cuarto'), original.token)]);
  assert.equal(saves.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal((saves.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason.name, 'ConstraintError');
  const current = (await getDraftInfo('ayuda'))!;
  assert.notEqual(current.token, original.token);
  assert.equal(rows(db).length, 1);
  const winner = saves[0].status === 'fulfilled' ? 'tercero' : 'cuarto';
  assert.deepEqual(await readDraft('ayuda', current.token), draft(winner));
  await assert.rejects(readDraft('ayuda', original.token), { name: 'ConstraintError' });
  assert.equal(await deleteDraft('ayuda', original.token), false);
});

test('borrar es atómico, y una escritura tardía no restaura ni pisa un reemplazo', async () => {
  memoryDatabase();
  const original = await writeDraft('ayuda', draft('primero'), null);
  const deleted = await Promise.all([deleteDraft('ayuda', original.token), deleteDraft('ayuda', original.token)]);
  assert.deepEqual(deleted.sort(), [false, true]);
  await assert.rejects(writeDraft('ayuda', draft('tardío'), original.token), { name: 'ConstraintError' });
  await assert.rejects(readDraft('ayuda', original.token), { name: 'ConstraintError' });
  assert.equal(await getDraftInfo('ayuda'), null);
  const replacement = await writeDraft('ayuda', draft('reemplazo'), null);
  await assert.rejects(writeDraft('ayuda', draft('tardío'), original.token), { name: 'ConstraintError' });
  assert.equal(await deleteDraft('ayuda', original.token), false);
  assert.deepEqual(await readDraft('ayuda', replacement.token), draft('reemplazo'));
});

test('borrar mientras se abre impide devolver una copia antigua', async () => {
  memoryDatabase();
  const info = await writeDraft('ayuda', draft('privado'), null);
  const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
  mock.method(crypto.subtle, 'decrypt', async (...args: Parameters<typeof decrypt>) => {
    await deleteDraft('ayuda', info.token);
    return decrypt(...args);
  });
  await assert.rejects(readDraft('ayuda', info.token), { name: 'ConstraintError' });
});

test('una copia corrupta o movida conserva su aviso y se puede descartar explícitamente', async () => {
  const db = memoryDatabase();
  const info = await writeDraft('ayuda', draft('privado'), null);
  const original = rows(db)[0];
  for (const changed of [
    { ...original, sealed: { ...original.sealed, ciphertext: new ArrayBuffer(0) } },
    { ...original, saved_at: '2026-12-22T12:00:00Z' },
    { ...original, kind: 'reporte' as const },
    { ...original, token: 'a'.repeat(32) },
  ]) {
    const corrupted = memoryDatabase([], [changed]);
    const metadata = (await getDraftInfo(changed.kind))!;
    await assert.rejects(readDraft(changed.kind, metadata.token), { name: 'DataError' });
    assert.equal(rows(corrupted).length, 1);
    assert.equal(await deleteDraft(changed.kind, metadata.token), true);
    assert.equal(rows(corrupted).length, 0);
  }
  const corrupted = memoryDatabase([], [{ ...original, token: undefined as unknown as string, saved_at: 'inválida' }]);
  assert.deepEqual(await getDraftInfo('ayuda'), { token: '', saved_at: '' });
  await assert.rejects(readDraft('ayuda', ''), { name: 'DataError' });
  assert.equal(await deleteDraft('ayuda', ''), true);
  const replacement = await writeDraft('ayuda', draft(), null);
  assert.equal(await deleteDraft('ayuda', ''), false);
  assert.deepEqual(await getDraftInfo('ayuda'), replacement);
  assert.equal(rows(corrupted).length, 1);
  assert.notEqual(info.token, '');
});

test('abrir valida la forma permitida incluso si el contenido está cifrado correctamente', async () => {
  const db = memoryDatabase();
  await writeDraft('ayuda', draft(), null);
  const original = rows(db)[0];
  const additionalData = new TextEncoder().encode(JSON.stringify(['borrador', original.kind, original.token, original.saved_at]));
  for (const value of [{ ...draft(), consent: true }, { ...draft(), photos: ['https://example.com/foto.jpg'] }, { ...draft(), at: { lat: 0, lng: 0, accuracy: -1 } }]) {
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: original.sealed.iv, additionalData }, original.sealed.secretKey, new TextEncoder().encode(JSON.stringify(value)));
    memoryDatabase([], [{ ...original, sealed: { ...original.sealed, ciphertext } }]);
    await assert.rejects(readDraft('ayuda', original.token), { name: 'DataError' });
    assert.equal(await deleteDraft('ayuda', original.token), true);
  }
});

test('fallos de espacio o cifrado mantienen intacta la copia anterior, sin alternativa en claro', async () => {
  const db = memoryDatabase();
  const info = await writeDraft('ayuda', draft('anterior'), null);
  db.faults.full = true;
  await assert.rejects(writeDraft('ayuda', draft('cambio'), info.token), { name: 'QuotaExceededError' });
  assert.deepEqual(await getDraftInfo('ayuda'), info);
  assert.deepEqual(await readDraft('ayuda', info.token), draft('anterior'));
  db.faults.full = false;
  mock.method(crypto.subtle, 'encrypt', async () => { throw new DOMException('No se pudo cifrar.', 'OperationError'); });
  await assert.rejects(writeDraft('ayuda', draft('cambio'), info.token), { name: 'OperationError' });
  mock.restoreAll();
  assert.deepEqual(await readDraft('ayuda', info.token), draft('anterior'));
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
  await assert.rejects(writeDraft('ayuda', draft('cambio'), info.token), { name: 'InvalidStateError' });
  assert.equal(rows(db).length, 1);
  assert.equal(JSON.stringify(rows(db)).includes('anterior'), false);
  assert.equal(await deleteDraft('ayuda', info.token), true);
  assert.equal(await getDraftInfo('ayuda'), null);
});

test('rechaza datos imposibles antes de alterar un borrador válido', async () => {
  memoryDatabase();
  const info = await writeDraft('ayuda', draft('anterior'), null);
  const invalid = [
    { ...draft(), phone: 123 }, { ...draft(), at: { lat: Infinity, lng: 0, accuracy: 1 } },
    { ...draft(), at: { lat: 0, lng: 181, accuracy: 1 } }, { ...draft(), photos: [photo, photo, photo, photo] },
    { ...draft(), photos: ['data:image/png;base64,AAAA'] }, { ...draft(), photos: ['data:image/jpeg;base64,!!!!'] },
    { ...draft(), photos: [photo + 'A'.repeat(1_600_000)] }, { ...draft(), photos: new Array(1) },
  ];
  for (const value of invalid) await assert.rejects(writeDraft('ayuda', value as DraftContent, info.token), { name: 'DataError' });
  assert.deepEqual(await readDraft('ayuda', info.token), draft('anterior'));
});

test('los borradores quedan fuera de la cola y se conserva el formato de los envíos pendientes', async () => {
  const payload = { kind: 'ayuda', idempotency_key: 'viejo', written_at: saved_at, details: 'pendiente antiguo', phone: '0997654321', photos: [] };
  const legacy: StoredPending = { key: 'viejo', kind: 'ayuda', saved_at, payload };
  const db = memoryDatabase([legacy]);
  const help = await writeDraft('ayuda', draft('solo teléfono'), null);
  await writeDraft('reporte', draft('otro borrador'), null);
  await insertPending('reporte', 'nuevo', { kind: 'reporte', idempotency_key: 'nuevo', written_at: saved_at, details: 'pendiente nuevo', photos: [] });
  assert.deepEqual((await pendingSnapshot()).items.map((item) => item.key), ['viejo', 'nuevo']);
  assert.deepEqual((await readPendingRecord('viejo')).payload, payload);
  assert.ok(db.rows().every((row) => row.sealed && !row.payload));
  const requests = network();
  await sendPending();
  assert.deepEqual(requests.map((request) => request.idempotency_key), ['viejo', 'nuevo']);
  assert.equal(JSON.stringify(requests).includes('solo teléfono'), false);
  assert.equal(JSON.stringify(requests).includes('otro borrador'), false);
  assert.deepEqual(await readDraft('ayuda', help.token), draft('solo teléfono'));
  assert.equal(rows(db).length, 2);
});

test('si otra pestaña ya entregó el pedido, la copia abierta no crea un pendiente con otra clave', async () => {
  memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Pedido entregado'), null);
  const key = 'entregado';
  const body = { kind: 'ayuda', idempotency_key: key, tracking_hash: 'a'.repeat(64) };
  const deliver = mock.fn(async () => { await deleteDraft('ayuda', token); });
  await submitHelpDraft(token, key, body, deliver);
  await assert.rejects(submitHelpDraft(token, key, { ...body, tracking_hash: 'b'.repeat(64) }, deliver), /otra pestaña/);
  assert.equal(deliver.mock.callCount(), 1);
  assert.equal((await pendingSnapshot()).items.length, 0);
});

test('sin Web Locks, solo una pestaña puede enviar el borrador mientras la otra pierde la señal', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('En curso'), null);
  const key = 'simultaneo';
  const body = { kind: 'ayuda', idempotency_key: key, tracking_hash: 'a'.repeat(64) };
  const other = { ...body, tracking_hash: 'b'.repeat(64) };
  await submitHelpDraft(token, key, body, async () => {
    await assert.rejects(submitHelpDraft(token, key, other, async () => {
      await insertPending('ayuda', key, other, token);
    }), /enviando este borrador en otra pestaña/);
    await cleanupSentDraft('ayuda', key, token);
  });
  assert.equal(db.rows().length, 0);
  assert.equal(await getDraftInfo('ayuda'), null);
});

test('sin Web Locks, un fallo permite reintentar y el cierre inesperado no bloquea el borrador para siempre', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Reintento'), null);
  const body = { kind: 'ayuda', idempotency_key: 'reintento' };
  await assert.rejects(submitHelpDraft(token, 'reintento', body, async () => { throw new Error('Error de envío'); }), /Error de envío/);
  await submitHelpDraft(token, 'reintento', body, async () => {
    mock.timers.tick(181_000);
    await submitHelpDraft(token, 'reintento', body, async () => { await cleanupSentDraft('ayuda', 'reintento', token); });
  });
  assert.equal(await getDraftInfo('ayuda'), null);
});

test('al volver la señal, una segunda pestaña respeta el pedido pendiente de la primera', async () => {
  memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Pedido en espera'), null);
  const key = 'en-espera';
  const body = { kind: 'ayuda', idempotency_key: key, tracking_hash: 'a'.repeat(64) };
  await savePending('ayuda', key, body, token);
  await pendingSnapshot();
  const requests = network();
  const refreshed = mock.fn();
  window.addEventListener(PENDING_CHANGED, refreshed, { once: true });
  const result = await submitHelpDraft(token, key, { ...body, tracking_hash: 'b'.repeat(64) }, async () => {
    assert.fail('La segunda pestaña no debe enviar otra huella');
  });
  assert.equal(result, 'existing');
  assert.equal(refreshed.mock.callCount(), 1, 'La otra pestaña debe actualizar la lista de pendientes de inmediato');
  await sendPending();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].tracking_hash, body.tracking_hash);
});

test('dos pestañas que envían la misma versión sin señal comparten un solo pendiente', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Prueba'), null);
  const key = 'borrador-compartido';
  const body = { kind: 'ayuda', idempotency_key: key, details: 'Prueba', lopdp_consent_accepted: true, tracking_hash: 'a'.repeat(64) };
  const otherTab = { ...body, tracking_hash: 'b'.repeat(64) };
  assert.equal(await savePending('ayuda', key, body, token), true);
  assert.equal(await savePending('ayuda', key, otherTab, token), false);
  assert.equal((await readPendingRecord(key)).payload.tracking_hash, body.tracking_hash);
  assert.equal((await pendingSnapshot()).items.length, 1);
  assert.equal(await getDraftInfo('ayuda'), null);
  await assert.rejects(writeDraft('ayuda', draft('Prueba'), token), { name: 'ConstraintError' });
  assert.equal(await savePending('ayuda', key, otherTab, token), false);
  await assert.rejects(savePending('ayuda', key, { ...otherTab, details: 'otro' }, token), { name: 'ConstraintError' });
  await assert.rejects(savePending('ayuda', key, { ...otherTab, lopdp_consent_accepted: false }, token), { name: 'ConstraintError' });
  await assert.rejects(savePending('ayuda', key, { ...otherTab, phone: '0991234567' }, token), { name: 'ConstraintError' });
  await assert.rejects(savePending('reporte', key, { ...otherTab, kind: 'reporte' }, token), { name: 'ConstraintError' });
  await assert.rejects(savePending('ayuda', key, otherTab), { name: 'ConstraintError' });
  const requests = network();
  await sendPending();
  assert.equal(await savePending('ayuda', key, otherTab, token), false);
  await sendPending();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].details, 'Prueba');
  assert.equal(requests[0].tracking_hash, body.tracking_hash);
  assert.equal(requests[0].lopdp_consent_accepted, true);
  assert.ok(!('draftToken' in requests[0]));
  assert.equal(db.rows()[0].sent?.id, 'AE-123');
  assert.ok(!db.rows()[0].sealed && !db.rows()[0].draftToken);
  assert.deepEqual((await pendingSnapshot()).items, [{ key, kind: 'ayuda', saved_at, sent: { id: 'AE-123', no_photos: false } }]);
});

test('la diferencia de seguimiento no se omite para un borrador de reporte', async () => {
  memoryDatabase();
  const { token } = await writeDraft('reporte', draft('Prueba'), null);
  const body = { kind: 'reporte', idempotency_key: 'reporte-con-seguimiento', details: 'Prueba', tracking_hash: 'a'.repeat(64) };
  assert.equal(await insertPending('reporte', body.idempotency_key, body, token), true);
  assert.equal(await insertPending('reporte', body.idempotency_key, body, token), false);
  await assert.rejects(insertPending('reporte', body.idempotency_key, { ...body, tracking_hash: 'b'.repeat(64) }, token), { name: 'ConstraintError' });
  assert.equal((await readPendingRecord(body.idempotency_key)).payload.tracking_hash, body.tracking_hash);
});

test('sin más espacio solo se reconoce un pendiente ya guardado con los mismos datos', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Una copia'), null);
  const body = { kind: 'ayuda', idempotency_key: 'uno', details: 'Una copia' };
  await savePending('ayuda', 'uno', body, token);
  await pendingSnapshot();
  db.faults.full = true;
  await savePending('ayuda', 'uno', body, token);
  await assert.rejects(savePending('ayuda', 'uno', { ...body, details: 'Otra' }, token), { name: 'QuotaExceededError' });
  await assert.rejects(savePending('ayuda', 'dos', { ...body, idempotency_key: 'dos' }, token), { name: 'QuotaExceededError' });
  assert.equal((await pendingSnapshot()).items.length, 1);
  assert.equal((await readPendingRecord('uno')).payload.details, 'Una copia');
});

test('un cierre entre guardar el envío y borrar el borrador no deja dos copias al volver', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Prueba'), null);
  const pending = { kind: 'ayuda', idempotency_key: 'original', details: 'Prueba', lopdp_consent_accepted: true };
  await savePending('ayuda', 'original', pending, token);
  const queued = db.rows();
  const drafts = rows(db);
  memoryDatabase(queued, drafts);
  assert.equal((await pendingSnapshot()).items.length, 1);
  assert.equal(await getDraftInfo('ayuda'), null);
  assert.equal((await readPendingRecord('original')).payload.details, 'Prueba');

  memoryDatabase(queued, drafts);
  const later = await writeDraft('ayuda', draft('Otro pedido'), token);
  await pendingSnapshot();
  assert.deepEqual(await readDraft('ayuda', later.token), draft('Otro pedido'));
});

test('una pestaña reconoce el envío aunque otra termine de borrar el borrador mientras se compara', async () => {
  memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Una copia'), null);
  const body = { kind: 'ayuda', idempotency_key: 'compartido', details: 'Una copia' };
  await savePending('ayuda', 'compartido', body, token);
  const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
  mock.method(crypto.subtle, 'decrypt', async (...args: Parameters<typeof decrypt>) => {
    await pendingSnapshot();
    return decrypt(...args);
  });
  await savePending('ayuda', 'compartido', body, token);
  assert.equal((await pendingSnapshot()).items.length, 1);
  assert.equal(await getDraftInfo('ayuda'), null);
});

function blockDraftStorage() {
  const open = indexedDB.open.bind(indexedDB);
  return mock.method(indexedDB, 'open', (name: string, version?: number) => {
    if (name === draftDatabase) throw new DOMException('No disponible', 'InvalidStateError');
    return open(name, version);
  });
}

test('si el almacenamiento deja de estar disponible, el pedido abierto aún se puede enviar con señal', async () => {
  memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Listo para enviar'), null);
  const blocked = blockDraftStorage();
  const deliver = mock.fn(async () => {});
  try {
    await submitHelpDraft(token, 'unico', { kind: 'ayuda', idempotency_key: 'unico' }, deliver);
  } finally {
    blocked.mock.restore();
  }
  assert.equal(deliver.mock.callCount(), 1);
});

test('si falla la limpieza tras la entrega en línea, una segunda pestaña no ofrece otra clave', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Entrega confirmada'), null);
  const blocked = blockDraftStorage();
  try {
    assert.equal(await cleanupSentDraft('ayuda', 'confirmado', token), false);
    assert.equal(db.rows().length, 1);
    assert.ok(db.rows()[0].cleanupOnly && !db.rows()[0].sealed && !db.rows()[0].payload);
  } finally {
    blocked.mock.restore();
  }
  const body = { kind: 'ayuda', idempotency_key: 'confirmado', tracking_hash: 'b'.repeat(64) };
  await assert.rejects(submitHelpDraft(token, 'confirmado', body, async () => {
    assert.fail('El pedido confirmado no debe volver a enviarse');
  }), /otra pestaña/);
  const requests = network();
  await sendPending();
  assert.equal(requests.length, 0);
  assert.equal(db.rows().length, 0);
  assert.equal(await getDraftInfo('ayuda'), null);
});

test('si el borrado falla al entregar, se reintenta sin reenviar y se avisa al formulario', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('reporte', draft('Pendiente'), null);
  await savePending('reporte', 'sin-acceso', { kind: 'reporte', idempotency_key: 'sin-acceso', details: 'Pendiente' }, token);
  const blocked = blockDraftStorage();
  const requests = network();
  await sendPending();
  assert.equal(requests.length, 1);
  assert.equal(db.rows()[0].sent?.id, 'AE-123');
  assert.ok(!db.rows()[0].sealed);
  blocked.mock.restore();

  const removed = mock.fn();
  window.addEventListener(DRAFT_SENT, removed);
  await pendingSnapshot();
  await sendPending();
  assert.equal(removed.mock.callCount(), 1);
  assert.equal(requests.length, 1);
  assert.equal(await getDraftInfo('reporte'), null);
  assert.ok(!('draftToken' in db.rows()[0]));
});

test('limpiar el borrador durante el envío no invalida el recibo en curso', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Prueba'), null);
  await savePending('ayuda', 'en-vuelo', { kind: 'ayuda', idempotency_key: 'en-vuelo', details: 'Prueba' }, token);
  const blocked = blockDraftStorage();
  const requests = network(async () => {
    blocked.mock.restore();
    await pendingSnapshot();
  });
  await sendPending();
  assert.equal(db.rows()[0].sent?.id, 'AE-123');
  assert.ok(!db.rows()[0].sealed && !db.rows()[0].draftToken);
  await sendPending();
  assert.equal(requests.length, 1);
  assert.equal(await getDraftInfo('ayuda'), null);
});

for (const delivered of [true, false]) {
  test(`borrar ${delivered ? 'el recibo' : 'el envío'} sin acceso al borrador conserva solo la tarea de limpieza`, async () => {
    const db = memoryDatabase();
    const { token } = await writeDraft('ayuda', draft('Prueba'), null);
    await savePending('ayuda', 'borrar', { kind: 'ayuda', idempotency_key: 'borrar', details: 'Prueba' }, token);
    const blocked = blockDraftStorage();
    const requests = network();
    if (delivered) await sendPending();
    await removePending('borrar');
    assert.deepEqual(await pendingSnapshot(), { items: [], storageError: true });
    assert.ok(db.rows().every((row) => !row.sent && !row.sealed && !row.payload));
    await sendPending();
    blocked.mock.restore();
    await sendPending();
    assert.equal(requests.length, delivered ? 1 : 0);
    assert.equal(await getDraftInfo('ayuda'), null);
    assert.equal(db.rows().length, 0);
  });
}

test('sin espacio para guardar la tarea de limpieza, cancelar igual impide el reenvío', async () => {
  const db = memoryDatabase();
  const { token } = await writeDraft('ayuda', draft('Cancelar'), null);
  await savePending('ayuda', 'cuota', { kind: 'ayuda', idempotency_key: 'cuota', details: 'Cancelar' }, token);
  const requests = network();
  db.faults.full = true;
  await removePending('cuota');
  assert.equal(db.rows().length, 0);
  db.faults.full = false;
  await sendPending();
  assert.equal(requests.length, 0);
  assert.equal(await getDraftInfo('ayuda'), null);
});
