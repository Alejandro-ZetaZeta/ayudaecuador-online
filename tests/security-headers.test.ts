import assert from 'node:assert/strict';
import { it } from 'node:test';
import { startTestServer } from './helpers.ts';

it('la página solo puede cargar mapas de OpenStreetMap, no servicios de Google Maps', async () => {
  const server = await startTestServer({ NODE_ENV: 'production' });
  try {
    const response = await fetch(`${server.baseUrl}/api/health`);
    const csp = response.headers.get('content-security-policy') ?? '';
    const rule = (name: string) => csp.split('; ').find((part) => part.startsWith(`${name} `));
    assert.equal(rule('script-src'), "script-src 'self' 'unsafe-inline'");
    assert.equal(rule('connect-src'), "connect-src 'self'");
    assert.equal(rule('img-src'), "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org");
  } finally {
    await server.stop();
  }
});
