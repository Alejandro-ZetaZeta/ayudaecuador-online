import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { startTestServer, type StartedServer } from './helpers.ts';

// La misma prueba cubre el reinicio cuando el servidor incluye el almacén persistente.
const persistent = existsSync(new URL('../server/persistence.ts', import.meta.url));

test('una recepción conserva un único evento al reenviar el QR' + (persistent ? ' tras reiniciar' : ''), {
  timeout: 60_000,
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ayudaec-qr-reinicio-'));
  const env = {
    PERSISTENCE_DIR: dir,
    PERSISTENCE_DISABLED: '0',
    LOPDP_HMAC_KEY: randomUUID(),
    RECEIPT_SIGNING_KEY: randomUUID(),
    PHASE2_CONTACT_KEY: randomUUID(),
    REDIR_API_KEY: '',
    REDIR_OAUTH_ACCESS_TOKEN: '',
    PUBLIC_APP_ORIGIN: '',
  };
  const key = randomUUID();
  let server: StartedServer | undefined;

  async function confirm(baseUrl: string, folio: string, requestKey = key) {
    const res = await fetch(baseUrl + '/api/v1/donations/' + encodeURIComponent(folio) + '/confirm-qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestKey },
      body: JSON.stringify({ receiver_name: 'Bodega de prueba', source_mode: 'offline_sync' }),
    });
    assert.equal(res.status, 200, 'El servidor debe reconocer el lote y aceptar la recepción');
    return res.json() as Promise<{
      message: string;
      deduplicated: boolean;
      donation: {
        folio: string;
        status: string;
        history: Array<{ status: string }>;
        qr_confirmation: { confirmed_at: string };
      };
    }>;
  }

  try {
    server = await startTestServer(env);
    const res = await fetch(server.baseUrl + '/api/v1/donations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actor_type: 'organizacion',
        donor_name: 'Organización ficticia',
        donor_contact: 'prueba@example.invalid',
        intent: 'donar_bienes',
        category: 'agua',
        item_description: 'Agua embotellada de prueba',
        quantity: '20 cajas',
        origin_province: 'Pichincha',
        target_center_slug: 'mtdh-pichincha-quito-norte',
      }),
    });
    assert.equal(res.status, 201);
    const { donation } = (await res.json()) as { donation: { folio: string; short_url: string } };
    assert.match(donation.short_url, /^\/r\//);
    const first = await confirm(server.baseUrl, donation.folio);
    assert.equal(first.deduplicated, false);
    assert.match(first.message, /Recepción .* registrada por QR/);
    assert.equal(first.donation.status, 'verificado');
    assert.ok(first.donation.qr_confirmation.confirmed_at);

    // La bodega pierde la respuesta. Al reconectarse reenvía la misma operación.
    if (persistent) {
      await server.stop();
      server = await startTestServer(env);
    }
    const retry = await confirm(server.baseUrl, donation.folio);
    assert.equal(retry.deduplicated, true);
    assert.equal(retry.donation.folio, donation.folio);
    assert.equal(retry.donation.status, 'verificado');
    assert.deepEqual(retry.donation.qr_confirmation, first.donation.qr_confirmation);
    assert.deepEqual(retry.donation.history, first.donation.history);
    assert.equal(retry.donation.history.filter(event => event.status === 'verificado').length, 1);

    // Dos teléfonos pueden enviar la misma recepción con claves distintas.
    const anotherDevice = await confirm(server.baseUrl, donation.folio, randomUUID());
    assert.equal(anotherDevice.deduplicated, true);
    assert.deepEqual(anotherDevice.donation.qr_confirmation, first.donation.qr_confirmation);
    assert.deepEqual(anotherDevice.donation.history, first.donation.history);

    const conflict = await fetch(server.baseUrl + '/api/v1/donations/DON-EC-20000101-AAAA/confirm-qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ receiver_name: 'Otra bodega' }),
    });
    assert.equal(conflict.status, 409);
    assert.equal('donation' in await conflict.json(), false);

    const link = await fetch(server.baseUrl + donation.short_url, { redirect: 'manual' });
    assert.equal(link.status, 302);
    const location = link.headers.get('location');
    assert.ok(location);
    assert.equal(new URL(location, server.baseUrl).hash, '#lote-' + donation.folio);
  } finally {
    await server?.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
