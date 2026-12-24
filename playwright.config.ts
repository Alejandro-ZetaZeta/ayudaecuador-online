import { defineConfig, devices } from 'playwright/test';

/**
 * Pruebas de navegador. Cada una ejecuta un guion de docs/qa.
 *
 *   npm run test:e2e                      todas
 *   npm run test:e2e -- -g PUB-02         un guion
 *   npm run test:e2e -- --project=celular un tamaño
 *
 * En una PC usa el Chrome instalado. Sin Chrome: npx playwright install chromium
 * y luego BROWSER_CHANNEL=chromium npm run test:e2e
 */
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  outputDir: '.e2e/resultados',
  globalSetup: './tests/e2e/soporte/compilar.ts',
  fullyParallel: true,
  forbidOnly: ci,
  // Una prueba que solo pasa al segundo intento tiene un problema: no se reintenta.
  retries: 0,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : ci ? 4 : '40%',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [['github'], ['list']] : [['list']],
  use: {
    channel: process.env.BROWSER_CHANNEL || (ci ? undefined : 'chrome'),
    locale: 'es-EC',
    timezoneId: 'America/Guayaquil',
    serviceWorkers: 'block',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    // Solo si falla. Todos los datos son inventados.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'celular', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } } },
    { name: 'computadora', use: { viewport: { width: 1536, height: 864 } } },
  ],
});
