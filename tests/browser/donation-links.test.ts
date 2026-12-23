// npx playwright install chromium && npm run test:qr
// Para usar Chrome ya instalado: BROWSER_CHANNEL=chrome npm run test:qr
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { startTestServer, teamHeaders, type StartedServer } from '../helpers.ts';

let server: StartedServer;
let browser: Browser;
let label: { folio: string; short_url: string; target_url: string };
const missing = 'DON-EC-20000101-AAAA';

before(async () => {
  server = await startTestServer({
    NODE_ENV: 'production',
    PUBLIC_APP_ORIGIN: '',
    PERSISTENCE_DISABLED: '1',
    REDIR_API_KEY: '',
    REDIR_OAUTH_ACCESS_TOKEN: '',
  });
  const response = await fetch(server.baseUrl + '/api/v1/donations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      donor_name: 'Organización de prueba', donor_contact: 'prueba@example.invalid',
      // La búsqueda libre encuentra esta referencia, pero no es el folio del lote.
      category: 'agua', item_description: 'Agua para ' + missing, quantity: '20 cajas',
      target_center_slug: 'mtdh-pichincha-quito-norte',
    }),
  });
  assert.equal(response.status, 201);
  const { donation } = await response.json();
  const qr = await fetch(server.baseUrl + '/api/v1/donations/' + donation.folio + '/qr');
  assert.equal(qr.status, 200);
  label = await qr.json();
  assert.equal(label.folio, donation.folio);
  assert.equal(new URL(label.short_url).origin, server.baseUrl);
  assert.equal(label.target_url, server.baseUrl + '/#lote-' + donation.folio);
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    await server?.stop();
  }
});

for (const installed of [false, true]) {
  test('el QR abre el lote sin confirmar su recepción · ' + (installed ? 'PWA activa' : 'primera visita'), async t => {
    const context = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true });
    t.after(() => context.close());
    await context.route('**/*', route => new URL(route.request().url()).origin === server.baseUrl
      ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    if (installed) {
      await page.goto(server.baseUrl);
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    }
    await page.goto(label.short_url);
    await page.waitForURL(label.target_url);
    const scanner = page.getByLabel(/Folio o enlace de la etiqueta/);
    await scanner.waitFor();
    assert.equal(await scanner.inputValue(), label.folio);

    // Al cambiar de lote en la misma pestaña no se debe reutilizar la firma ni el receptor.
    await page.getByLabel(/Quién recibe/).fill('Recepción de prueba');
    await page.goto(server.baseUrl + '/#lote-' + missing.toLowerCase());
    await page.waitForFunction(folio => [...document.querySelectorAll('input')].some(i => i.value === folio), missing);
    assert.equal(await page.getByLabel(/Quién recibe/).inputValue(), '');

    // El público no ve los lotes sin recibir: se consulta como equipo.
    const lots = await (await fetch(server.baseUrl + '/api/v1/donations', { headers: teamHeaders('super_admin') })).json();
    assert.equal(lots.donations[0].status, 'comprometido');
    assert.equal(lots.donations[0].history.length, 1);

    await page.goto(server.baseUrl + '/#lote-%ZZ');
    await scanner.waitFor({ state: 'detached' });
    if (installed) {
      const response = await page.goto(server.baseUrl + '/r/no-existe-prueba');
      assert.equal(response?.status(), 404);
    }
  });
}
