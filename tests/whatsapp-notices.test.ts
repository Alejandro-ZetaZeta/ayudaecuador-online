import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { TEST_ADMIN_TOKEN, curatorTokenHeader, jsonFetch, startTestServer } from './helpers.ts';

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.ok(ok(), 'no llegó a tiempo');
};

it('avisa por WhatsApp sin datos personales, junta los siguientes y reintenta si falla', { timeout: 60000 }, async () => {
  const got: { url?: string; auth?: string; body: any; text: string }[] = [];
  let status = 500;
  const meta = http.createServer((req, res) => {
    let text = '';
    req.on('data', (c) => { text += c; });
    req.on('end', () => {
      got.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(text), text });
      res.writeHead(status, { 'Content-Type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((r) => meta.listen(0, '127.0.0.1', r));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayudaec-'));
  const server = await startTestServer({
    UPLOADS_DIR: dir, WHATSAPP_API_URL: `http://127.0.0.1:${(meta.address() as AddressInfo).port}/v1`,
    WHATSAPP_TOKEN: 'secreto', WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_NOTIFY_TO: '+593 99 000 0001', WHATSAPP_NOTIFY_MINUTES: '0.02',
  });
  const api = `${server.baseUrl}/api/v1/quick-reports`;
  const ask = (extra: object) => jsonFetch(api, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'ayuda', topic: 'medicina', phone: '0987654321', province: 'Manabí', place: 'Junto a la iglesia', details: 'Dato privado', ...extra }),
  });
  const state = async () => ((await jsonFetch(api, { headers: curatorTokenHeader(TEST_ADMIN_TOKEN) })).body as any).notices;
  try {
    assert.equal(await state(), 'sin_probar');
    assert.equal((await ask({ kind: 'reporte', topic: 'puente' })).res.status, 201);
    assert.equal((await ask({ idempotency_key: 'uno' })).res.status, 201, 'si WhatsApp falla, el pedido entra igual');
    await until(() => got.length > 0);
    assert.equal(await state(), 'con_fallas');
    await ask({ idempotency_key: 'uno' });
    await ask({ province: 'Guayas' });
    status = 200;
    const last = () => got[got.length - 1].body.template.components[0].parameters.map((p: any) => p.text);
    await until(() => last()[0] === '2');
    assert.deepEqual(last(), ['2', 'Manabí, Guayas'], 'el reporte y el reenvío no cuentan');
    assert.equal(await state(), 'activos');
    assert.equal(got[0].url, '/v1/123/messages');
    assert.equal(got[0].auth, 'Bearer secreto');
    assert.equal(got[0].body.to, '593990000001');
    for (const g of got) assert.doesNotMatch(g.text, /0987654321|iglesia|privado|medicina|AY-/i);
  } finally {
    await server.stop();
    meta.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
