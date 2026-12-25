import { test as base, expect, type BrowserContext, type Page } from 'playwright/test';
import { CLAVE, PERSONAS, simularAuthentik } from './authentik.ts';
import { credencial, Servidor, type Rol } from './servidor.ts';

export { expect, type Page };
export { type Rol, ROLES } from './servidor.ts';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const esLocal = (url: URL) => url.hostname === '127.0.0.1' || !url.protocol.startsWith('http');

/** Junta lo que no debería pasar en ninguna prueba. */
export class Vigilante {
  private readonly problemas: string[] = [];
  private readonly permitidos: RegExp[] = [];

  /** Respuesta 4xx o error de red que esta prueba provoca a propósito, como «422 POST /api/v1/quick-reports». */
  permitir(...patrones: RegExp[]) { this.permitidos.push(...patrones); }

  observar(context: BrowserContext) {
    const anotar = (problema: string) => this.problemas.push(problema);
    context.on('weberror', (e) => anotar(`error de JavaScript: ${e.error().stack ?? e.error()}`));
    context.on('console', (m) => {
      // Las respuestas con error se revisan abajo, con su dirección.
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) anotar(`consola: ${m.text()}`);
    });
    context.on('response', (r) => {
      if (r.status() >= 400) anotar(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
    });
  }

  revisar() {
    expect(this.problemas.filter((p) => !this.permitidos.some((ok) => ok.test(p))), 'errores en la consola o respuestas inesperadas').toEqual([]);
  }
}

/** Ningún dominio externo se toca: los cuadros del mapa se responden con un punto y lo demás se corta. */
export async function aislar(context: BrowserContext) {
  await context.route((url) => !esLocal(url), (route) => (
    /tile\.openstreetmap\.org$/.test(new URL(route.request().url()).hostname)
      ? route.fulfill({ contentType: 'image/png', body: PIXEL, headers: { 'Access-Control-Allow-Origin': '*' } })
      : route.abort()
  ));
}

export async function sinDesborde(page: Page, donde = page.url()) {
  const { ancho, visible, culpables } = await page.evaluate(() => {
    const visible = document.documentElement.clientWidth;
    const ancho = document.documentElement.scrollWidth;
    const culpables = ancho <= visible ? [] : [...document.body.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > visible + 1).slice(-3).map((el) => el.outerHTML.slice(0, 160));
    return { ancho, visible, culpables };
  });
  expect(ancho, `desborde horizontal en ${donde}: ${culpables.join('\n')}`).toBeLessThanOrEqual(visible);
}

interface Pruebas {
  /** Con cuentas de Authentik simulado, además de la credencial. */
  cuentas: boolean;
  entorno: Record<string, string>;
  app: Servidor;
  vigilante: Vigilante;
  /** Abre una dirección de la web, por ejemplo «ayuda» o «panel». */
  abrir: (hash?: string, page?: Page) => Promise<void>;
  /** Entra al panel por la pantalla, con la credencial del rol. */
  entrar: (rol: Rol, page?: Page) => Promise<void>;
  entrarConCuenta: (quien: keyof typeof PERSONAS, page?: Page) => Promise<void>;
  /** Desborde y errores hasta este momento: sirve para saber en qué página de un recorrido ocurrió. */
  revisarPagina: () => Promise<void>;
  /** Otra persona, en otro navegador. `instalada`: la web le abre también sin señal. */
  otraPersona: (opciones?: { instalada?: boolean }) => Promise<Page>;
}

export const test = base.extend<Pruebas, { authentik: Awaited<ReturnType<typeof simularAuthentik>> }>({
  authentik: [async ({}, use) => {
    const authentik = await simularAuthentik();
    await use(authentik);
    await authentik.cerrar();
  }, { scope: 'worker' }],
  cuentas: [false, { option: true }],
  entorno: [{}, { option: true }],

  app: async ({ cuentas, entorno, authentik }, use, info) => {
    const app = new Servidor({ issuer: cuentas ? authentik.issuer : undefined, entorno });
    try {
      await app.iniciar();
      await use(app);
      if (info.status !== info.expectedStatus) await info.attach('servidor', { body: app.salida, contentType: 'text/plain' });
    } finally {
      await app.borrar();
    }
  },
  baseURL: async ({ app }, use) => use(app.url),

  vigilante: async ({}, use) => use(new Vigilante()),
  context: async ({ context, vigilante }, use, info) => {
    await aislar(context);
    vigilante.observar(context);
    await use(context);
    if (info.status !== info.expectedStatus) return;
    for (const page of context.pages()) if (page.url().startsWith('http')) await sinDesborde(page);
    vigilante.revisar();
  },

  abrir: async ({ page, app }, use) => use(async (hash = '', donde = page) => {
    const destino = new URL(`/${hash && `#${hash}`}`, app.url).href;
    // Ir a la misma dirección no recarga la página, y aquí se quiere ver lo último.
    if (donde.url() === destino) await donde.reload();
    else await donde.goto(destino);
    await expect(donde.getByRole('heading', { level: 1 })).toBeVisible();
  }),
  entrar: async ({ page }, use) => use(async (rol, donde = page) => {
    if (!/#\w/.test(donde.url())) await donde.goto('/#panel');
    await donde.getByRole('banner').getByRole('button', { name: 'Entrar' }).click();
    const dialogo = donde.getByRole('dialog', { name: 'Entrar al panel del equipo' });
    const conCuenta = dialogo.getByText('Tengo una credencial del equipo');
    const campo = dialogo.getByLabel('Credencial del equipo');
    await expect(campo.or(conCuenta).first()).toBeVisible();
    if (await conCuenta.isVisible()) await conCuenta.click();
    await campo.fill(credencial(rol));
    await dialogo.getByRole('button', { name: 'Entrar', exact: true }).click();
    const sesion = donde.getByRole('dialog', { name: 'Tu sesión' });
    await expect(sesion.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await donde.keyboard.press('Escape');
    await expect(sesion).toBeHidden();
  }),
  entrarConCuenta: async ({ page }, use) => use(async (quien, donde = page) => {
    if (!/#\w/.test(donde.url())) await donde.goto('/#panel');
    const dialogo = donde.getByRole('dialog', { name: 'Entrar al panel del equipo' });
    if (!await dialogo.isVisible()) await donde.getByRole('banner').getByRole('button', { name: 'Entrar' }).click();
    await dialogo.getByRole('button', { name: 'Entrar con mi cuenta' }).click();
    await donde.getByLabel('Usuario').fill(PERSONAS[quien].usuario);
    await donde.getByLabel('Contraseña').fill(CLAVE);
    await donde.getByRole('button', { name: 'Continuar' }).click();
    await donde.waitForURL(/127\.0\.0\.1:\d+\/(\?entrar=[\w-]+)?#/);
  }),
  revisarPagina: async ({ page, vigilante }, use) => use(async () => {
    await sinDesborde(page);
    vigilante.revisar();
  }),
  otraPersona: async ({ browser, app, vigilante, contextOptions }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async ({ instalada = false } = {}) => {
      const context = await browser.newContext({ ...contextOptions, baseURL: app.url, serviceWorkers: instalada ? 'allow' : 'block' });
      contexts.push(context);
      await aislar(context);
      vigilante.observar(context);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },
});
