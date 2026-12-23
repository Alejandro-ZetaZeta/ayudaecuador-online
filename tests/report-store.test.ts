import assert from 'node:assert/strict';
import { it } from 'node:test';
import { openReport, reportStore, sealReport } from '../src/public/reportStore.ts';
import type { OutboxItem, ReportPayload } from '../src/public/reportOutboxTypes.ts';

const payload: ReportPayload = {
  kind: 'ayuda', topic: 'agua_comida', province: 'Manabí', place: 'Junto a la iglesia',
  details: 'Necesitamos agua. Dato privado.', phone: '0991234567', latitude: -1, longitude: -80,
  photos: ['data:image/png;base64,Zm90by1wcml2YWRh'], lopdp_consent_accepted: true, idempotency_key: 'prueba-local',
};
const item: OutboxItem = { key: payload.idempotency_key, kind: payload.kind, createdAt: 1234, attempts: 0, status: 'pending', retryAt: 0 };

it('cifra y recupera todos los datos privados con una clave no exportable', async () => {
  const sealed = await sealReport(payload, item);
  assert.equal(sealed.secretKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', sealed.secretKey));
  assert.deepEqual(await openReport(structuredClone(sealed), item), payload);
  const stored = Buffer.from(sealed.ciphertext);
  for (const value of [payload.phone, payload.details, payload.place, payload.photos[0]]) {
    assert.equal(stored.includes(value), false);
  }
});

it('usa claves e IV nuevos para cada envío cifrado', async () => {
  const a = await sealReport(payload, item);
  const b = await sealReport(payload, item);
  assert.notDeepEqual(a.iv, b.iv);
  assert.notDeepEqual(a.ciphertext, b.ciphertext);
  await assert.rejects(openReport({ ...a, secretKey: b.secretKey }, item), { name: 'DataError' });
});

it('rechaza un contenido alterado o asociado a otro envío', async () => {
  const sealed = await sealReport(payload, item);
  const ciphertext = sealed.ciphertext.slice(0);
  new Uint8Array(ciphertext)[0] ^= 1;
  await assert.rejects(openReport({ ...sealed, ciphertext }, item), { name: 'DataError' });
  await assert.rejects(openReport(sealed, { ...item, key: 'otro-envio' }), { name: 'DataError' });
  await assert.rejects(openReport(sealed, { ...item, createdAt: item.createdAt + 1 }), { name: 'DataError' });
  await assert.rejects(openReport(sealed, { ...item, kind: 'reporte' }), { name: 'DataError' });
});

it('rechaza datos inválidos antes de persistirlos', async () => {
  await assert.rejects(sealReport({ ...payload, lopdp_consent_accepted: false } as unknown as ReportPayload, item), { name: 'DataError' });
});

it('informa almacenamiento no disponible y conserva los errores de apertura', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  try {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
    await assert.rejects(reportStore.list(), { name: 'NotSupportedError' });
    const quota = new DOMException('Sin espacio.', 'QuotaExceededError');
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open() { throw quota; } } });
    await assert.rejects(reportStore.list(), (error) => error === quota);
    await assert.rejects(reportStore.insert(payload, item.createdAt), (error) => error === quota);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'indexedDB', descriptor);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});
