#!/bin/sh
# Ejecutar desde la raíz. No requiere un archivo .env ni publica puertos.
set -eu
image="${1:-ayudaecuador:prueba}"
docker build --build-arg VITE_GOOGLE_MAPS_API_KEY -t "$image" .
container=$(docker run -d --network none -e PORT=3100 -e PERSISTENCE_DISABLED=1 "$image")
trap 'docker rm -fv "$container" >/dev/null' EXIT

docker exec -i "$container" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { accessSync, constants, existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

assert.notEqual(process.getuid(), 0);
assert.equal(existsSync('dist/server.mjs'), false);
accessSync(process.env.PERSISTENCE_DIR || '.data', constants.W_OK);
const origin = 'http://127.0.0.1:' + process.env.PORT;
async function get(path, type) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') ?? '', type, path);
  console.log('OK', path);
  return response;
}

for (let attempt = 0; attempt < 50; attempt++) {
  try {
    await fetch(origin + '/api/v1/health', { signal: AbortSignal.timeout(1000) });
    break;
  } catch {
    await delay(200);
  }
}
const health = await (await get('/api/v1/health', /json/)).json();
assert.equal(health.ok, true);
const html = await (await get('/', /text\/html/)).text();
assert.match(html, /id="root"/);
const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(asset);
await get(asset, /javascript/);
const manifest = await (await get('/manifest.webmanifest', /json|manifest/)).json();
assert.equal(manifest.start_url, '/');
await get('/sw.js', /javascript/);
await get('/docs/DOCUMENTACION_COLABORADORES.md', /markdown/);
await get('/LICENSE', /text\/plain/);
await get('/portable/cpanel-python/requirements-cpanel.txt', /text\/plain/);
await get('/api/v1/federated/blueprints/schema_mariadb.sql', /text\/plain/);
JS
