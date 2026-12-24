import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';
import express from 'express';
import { compressPublicContent, serveWebFiles } from '../server/fastDelivery.ts';
import { startTestServer, type StartedServer } from './helpers.ts';

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

/** fetch descomprime solo; aquí hace falta ver los bytes que viajan. */
function rawGet(url: string, headers: Record<string, string> = { 'Accept-Encoding': 'gzip' }): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    http
      .get(url, { headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      })
      .on('error', reject);
  });
}

describe('archivos de la web', () => {
  const script = `console.log(${JSON.stringify('ayuda '.repeat(2000))});`;
  let dir: string;
  let server: http.Server;
  let base: string;

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aec-web-'));
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'index-AbCd1234.js'), script);
    fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><div id="root"></div>${' '.repeat(2000)}`);
    fs.writeFileSync(path.join(dir, 'sw.js'), `// ${'x'.repeat(2000)}`);
    const app = express();
    app.use(compressPublicContent());
    app.use(serveWebFiles(dir));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    base = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('viajan comprimidos y llegan iguales', async () => {
    const res = await rawGet(`${base}/assets/index-AbCd1234.js`);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], 'gzip');
    assert.match(String(res.headers.vary), /accept-encoding/i);
    assert.ok(res.body.length < script.length / 4);
    assert.equal(gunzipSync(res.body).toString('utf8'), script);
  });

  it('llegan sin comprimir a quien no lo admite', async () => {
    const res = await rawGet(`${base}/assets/index-AbCd1234.js`, {});
    assert.equal(res.headers['content-encoding'], undefined);
    assert.equal(res.body.toString('utf8'), script);
  });

  it('los que llevan huella se guardan un año', async () => {
    const res = await rawGet(`${base}/assets/index-AbCd1234.js`);
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
  });

  it('la portada y el service worker se comprueban en cada visita', async () => {
    for (const file of ['/', '/sw.js']) {
      const res = await rawGet(base + file);
      assert.equal(res.status, 200, file);
      assert.equal(res.headers['cache-control'], 'public, max-age=0', file);
      assert.ok(res.headers.etag, file);
    }
  });
});

describe('datos de la API', () => {
  let server: StartedServer;

  before(async () => {
    server = await startTestServer();
  });

  after(async () => {
    await server.stop();
  });

  it('la lista pública de centros viaja comprimida y completa', async () => {
    const plain = await rawGet(`${server.baseUrl}/api/public/centers`, {});
    const packed = await rawGet(`${server.baseUrl}/api/public/centers?origen=portada`);
    assert.equal(packed.status, 200);
    assert.equal(packed.headers['content-encoding'], 'gzip');
    assert.ok(packed.body.length < plain.body.length / 2);
    const data = JSON.parse(gunzipSync(packed.body).toString('utf8'));
    assert.deepEqual(Object.keys(data), Object.keys(JSON.parse(plain.body.toString('utf8'))));
  });

  it('el resto de la API no se comprime, aunque se pida', async () => {
    let checked = 0;
    for (const route of ['/api/v1/emergencies', '/api/v1/infrastructure', '/api/public/lopdp/policy', '/API/v1/emergencies']) {
      const res = await rawGet(server.baseUrl + route);
      assert.equal(res.status, 200, route);
      assert.equal(res.headers['content-encoding'], undefined, route);
      if (res.body.length > 1024) checked += 1;
    }
    assert.ok(checked > 0, 'al menos una respuesta debe superar el mínimo que se comprime');
  });
});
