import { expect, test, type Page } from './soporte/base.ts';
import { crearCentro, llenarPedido, NOMBRE_CENTRO, pedidos, PRIVADO, publicarAyuda } from './soporte/datos.ts';

const espera = (page: Page) => page.getByRole('region', { name: 'Lo que enviaste' });
const consentimiento = (page: Page) => page.getByRole('checkbox', { name: /^Autorizo que se guarden mis datos y fotos/ });

async function guardarConPermiso(page: Page) {
  await expect(consentimiento(page)).not.toBeChecked();
  await expect(espera(page)).toBeHidden();
  await page.getByRole('button', { name: 'Guardar y enviar al volver la señal' }).click();
  await expect(page.getByText('Marca la casilla si quieres guardar y enviar después.')).toBeVisible();
  await expect(espera(page)).toBeHidden();
  await consentimiento(page).check();
  await page.getByRole('button', { name: 'Guardar y enviar al volver la señal' }).dblclick();
}

async function pedirSinSenal(page: Page) {
  await page.context().setOffline(true);
  await llenarPedido(page, PRIVADO.detalle);
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await guardarConPermiso(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Lo guardamos en tu teléfono' })).toBeVisible();
  await expect(espera(page)).toContainText('Falta confirmar la entrega de tu pedido de ayuda');
}

test('SIN-01 · Un pedido sin señal espera y sale solo', async ({ page, context, app, abrir }) => {
  // Se escribe con dos horas de atraso, como quien pasó ese rato sin señal
  const escrito = Date.now() - 2 * 3_600_000;
  await page.clock.install({ time: escrito });
  await abrir('ayuda');
  await pedirSinSenal(page);
  await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
  expect(await pedidos(app)).toHaveLength(0);

  await context.setOffline(false);
  await expect(page.getByRole('heading', { level: 1, name: 'Listo, ya lo recibimos' })).toBeVisible();
  await expect(espera(page)).toContainText('Tu pedido de ayuda ya llegó');
  const [pedido, ...otros] = await pedidos(app);
  expect(otros).toHaveLength(0);
  await expect(espera(page)).toContainText(pedido.id);
  expect(pedido).toMatchObject({ details: PRIVADO.detalle, phone: PRIVADO.telefono });
  expect(Math.abs(Date.parse(pedido.written_at) - escrito), 'el equipo ve cuándo se escribió').toBeLessThan(60_000);
  await espera(page).getByRole('button', { name: 'Ya lo anoté' }).click();
  await expect(espera(page)).toBeHidden();
});

for (const opcion of ['reintentar ahora', 'guardar con autorización']) {
  test(`SIN-02 · No se duplican pedidos (${opcion})`, async ({ page, app, abrir }) => {
    await abrir('ayuda');
    // El servidor lo recibe, pero la respuesta se pierde en el camino
    let perdidas = 0;
    const enviados: { idempotency_key: string; written_at: string }[] = [];
    await page.route('**/api/v1/quick-reports', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      enviados.push(route.request().postDataJSON());
      if (perdidas) return route.fallback();
      perdidas++;
      await route.fetch();
      await route.abort('connectionreset');
    });
    await llenarPedido(page, 'Primer pedido inventado');
    await page.getByRole('button', { name: 'Pedir ayuda' }).click();
    await expect(consentimiento(page)).not.toBeChecked();
    await expect(espera(page)).toBeHidden();
    expect(await pedidos(app)).toHaveLength(1);
    if (opcion === 'reintentar ahora') {
      await page.getByRole('button', { name: 'Intentar otra vez' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
      await expect(espera(page)).toBeHidden();
    } else {
      await guardarConPermiso(page);
      const ahora = espera(page).getByRole('button', { name: 'Enviar ahora' });
      const llego = espera(page).getByText('Tu pedido de ayuda ya llegó');
      await expect(ahora.or(llego)).toBeVisible();
      if (await ahora.isVisible()) await ahora.click();
      await expect(llego).toBeVisible();
      await espera(page).getByRole('button', { name: 'Ya lo anoté' }).click();
    }
    expect(perdidas).toBe(1);
    expect(await pedidos(app)).toHaveLength(1);
    expect(enviados.length).toBeGreaterThanOrEqual(2);
    expect(enviados[0].idempotency_key).toBeTruthy();
    expect(enviados[0].written_at).toBeTruthy();
    for (const enviado of enviados.slice(1)) {
      expect(enviado).toMatchObject({ idempotency_key: enviados[0].idempotency_key, written_at: enviados[0].written_at });
    }

    await abrir();
    await abrir('ayuda');
    await llenarPedido(page, 'Segundo pedido inventado');
    await page.getByRole('button', { name: 'Pedir ayuda' }).dblclick();
    await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
    expect((await pedidos(app)).map((p) => p.details).sort()).toEqual(['Primer pedido inventado', 'Segundo pedido inventado']);
  });
}

test('SIN-03 · Borrar un pedido que espera', async ({ page, context, app, abrir }) => {
  await abrir('ayuda');
  await pedirSinSenal(page);
  await espera(page).getByRole('button', { name: 'Borrar' }).click();
  await espera(page).getByRole('button', { name: 'No borrar' }).click();
  await espera(page).getByRole('button', { name: 'Borrar' }).click();
  await espera(page).getByRole('button', { name: 'Sí, borrar y detener reintentos' }).click();
  await expect(espera(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Este envío ya no está guardado' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeHidden();
  await abrir('ayuda');
  await expect(espera(page)).toBeHidden();
  expect(await pedidos(app)).toHaveLength(0);
});

test('SIN-04 · El pedido sigue ahí al cerrar y abrir', async ({ page, context, app, abrir }) => {
  await abrir('ayuda');
  await pedirSinSenal(page);
  await page.close();
  await context.setOffline(false);
  const nueva = await context.newPage();
  await abrir('', nueva);
  await expect(espera(nueva)).toContainText('Tu pedido de ayuda ya llegó');
  expect(await pedidos(app)).toHaveLength(1);
});

test.describe('con la app instalada en el teléfono', () => {
  test.use({ serviceWorkers: 'allow' });

  test('SIN-05 · Abrir la web sin señal', async ({ page, context, abrir }) => {
    await abrir();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '¿Qué necesitas?' })).toBeVisible();
    await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
    await page.getByRole('navigation', { name: 'Qué quieres hacer' }).getByRole('link', { name: /^Necesito ayuda/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Necesito ayuda' })).toBeVisible();
  });

  test('SIN-10 · Ver dónde hay ayuda sin señal', async ({ page, context, app, abrir }) => {
    await publicarAyuda(app, await crearCentro(app));
    await abrir();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await abrir('donde-hay-ayuda');
    const lugar = page.getByRole('main').getByRole('listitem').filter({ hasText: NOMBRE_CENTRO });
    await expect(lugar).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
    await lugar.getByRole('button').click();
    await expect(lugar).toContainText('Todos los días, de 9:00 a 13:00');
    // Los albergues no se guardan en el teléfono: se dice que la lista está incompleta.
    await expect(page.getByText('No pudimos cargar todos los lugares')).toBeVisible();
  });
});
