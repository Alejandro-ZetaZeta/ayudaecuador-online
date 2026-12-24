import { expect, test, type Page } from './soporte/base.ts';
import { crearCentro, llenarPedido, NOMBRE_CENTRO, pedidos, PRIVADO, publicarAyuda } from './soporte/datos.ts';

const espera = (page: Page) => page.getByRole('region', { name: 'Lo que enviaste' });

async function pedirSinSenal(page: Page) {
  await page.context().setOffline(true);
  await llenarPedido(page, PRIVADO.detalle);
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lo guardamos en tu teléfono' })).toBeVisible();
  await expect(espera(page)).toContainText('Tu pedido de ayuda todavía no se envió');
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

test('SIN-02 · No se duplican pedidos', async ({ page, app, abrir }) => {
  await abrir('ayuda');
  // El servidor lo recibe, pero la respuesta se pierde en el camino
  let perdidas = 0;
  await page.route('**/api/v1/quick-reports', async (route) => {
    if (route.request().method() !== 'POST' || perdidas) return route.fallback();
    perdidas++;
    await route.fetch();
    await route.abort('connectionreset');
  });
  await llenarPedido(page, 'Primer pedido inventado');
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(espera(page)).toBeVisible();
  // Se puede enviar solo antes de llegar al botón: vale cualquiera de los dos caminos
  const ahora = espera(page).getByRole('button', { name: 'Enviar ahora' });
  const llego = espera(page).getByText('Tu pedido de ayuda ya llegó');
  await expect(ahora.or(llego)).toBeVisible();
  if (await ahora.isVisible()) await ahora.click();
  await expect(llego).toBeVisible();
  expect(perdidas).toBe(1);
  expect(await pedidos(app)).toHaveLength(1);
  await espera(page).getByRole('button', { name: 'Ya lo anoté' }).click();

  await abrir();
  await abrir('ayuda');
  await llenarPedido(page, 'Segundo pedido inventado');
  await page.getByRole('button', { name: 'Pedir ayuda' }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
  expect((await pedidos(app)).map((p) => p.details).sort()).toEqual(['Primer pedido inventado', 'Segundo pedido inventado']);
});

test('SIN-03 · Borrar un pedido que espera', async ({ page, context, app, abrir }) => {
  await abrir('ayuda');
  await pedirSinSenal(page);
  await espera(page).getByRole('button', { name: 'Borrar' }).click();
  await espera(page).getByRole('button', { name: 'No borrar' }).click();
  await espera(page).getByRole('button', { name: 'Borrar' }).click();
  await espera(page).getByRole('button', { name: 'Sí, borrar sin enviar' }).click();
  await expect(espera(page)).toBeHidden();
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
    await expect(lugar.getByRole('link', { name: /^Cómo llegar/ })).toBeVisible();
    // Los albergues también se guardan en el teléfono: la lista está completa.
    await expect(page.getByText('Ves la última lista disponible')).toBeVisible();
    await expect(page.getByText('No pudimos cargar todos los lugares')).toBeHidden();
  });

  test('SIN-13 · Ver los albergues guardados en «Dónde hay ayuda»', async ({ page, context, app, abrir }, info) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: -0.95, longitude: -80.72, accuracy: 20 });
    await publicarAyuda(app, await crearCentro(app));
    await abrir();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await abrir('donde-hay-ayuda');
    const elegir = (que: string) => page.getByRole('group', { name: 'Qué necesitas' }).locator('label', { hasText: que }).click();
    const albergues = page.getByRole('region', { name: 'Dónde dormir' }).getByRole('listitem');
    const filas = async () => (await albergues.getByRole('heading', { level: 3 }).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
    const aviso = page.getByText('Ves la última lista disponible');
    const buscarCerca = async () => {
      await elegir('Dónde dormir');
      await page.getByRole('button', { name: 'Cerca de mí' }).click();
      await expect(albergues.filter({ hasText: / km/ }).first()).toBeVisible();
    };
    await buscarCerca();
    const conSenal = await filas();
    await albergues.first().getByRole('button').click();
    await expect(albergues.first().getByRole('link', { name: /^Buscar en Google Maps/ })).toBeVisible();
    await expect(aviso).toBeHidden();

    // Se corta la señal con la página abierta: se quitan los enlaces que ya no abren.
    await context.setOffline(true);
    await expect(aviso).toBeVisible();
    await expect(albergues.first().getByRole('link')).toHaveCount(0);

    await page.reload();
    await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
    // La copia sirve para llegar: los mismos albergues, en el mismo orden, con su dirección, su distancia y su fecha.
    await buscarCerca();
    expect(await filas()).toEqual(conSenal);
    await expect(albergues.locator('time')).toHaveCount(conSenal.length);
    await expect(albergues.getByRole('button')).toHaveCount(0);
    await expect(aviso).toBeVisible();
    await expect(page.getByText(/^Última descarga de albergues: Hoy, /)).toBeVisible();
    await expect(page.getByText('No pudimos cargar todos los lugares')).toBeHidden();
    if (info.project.name === 'celular') await page.getByRole('button', { name: 'Ver mapa' }).click();
    await expect(page.getByRole('region', { name: 'Mapa: dónde hay ayuda' }).locator('.pub-pin--center').first()).toBeVisible();
    await elegir('Salud');
    await expect(page.getByRole('region', { name: 'Dónde hay atención de salud' }).getByRole('listitem').first()).toContainText('un lugar donde dormir');
    // Sin albergues en una provincia no se afirma que no los hay: solo que la copia no los tiene.
    await elegir('Dónde dormir');
    await page.getByLabel('Provincia', { exact: true }).selectOption('Galápagos');
    await expect(page.getByText('La copia disponible no tiene lugares confirmados donde dormir en Galápagos.')).toBeVisible();

    await page.getByRole('main').getByRole('link', { name: 'Pedir ayuda' }).click();
    await page.getByRole('radio', { name: 'Un lugar donde dormir' }).check({ force: true });
    const cerca = page.getByRole('region', { name: 'Albergues que conocemos' });
    await expect(cerca.getByRole('listitem').first()).toBeVisible();
    await expect(cerca.getByRole('listitem').getByRole('button')).toHaveCount(0);
    await expect(cerca).toContainText('Ves la última lista disponible');
    await page.getByLabel('Provincia', { exact: true }).selectOption('Galápagos');
    await expect(page.getByText('La copia disponible no tiene albergues registrados en Galápagos. Puede haber registros nuevos que aún no descargaste. Envía tu pedido igual.')).toBeVisible();

    // Mientras no había señal, el equipo marcó como lleno el primer albergue de la lista.
    await abrir('donde-hay-ayuda');
    await buscarCerca();
    const { body } = await app.api('GET', '/api/public/reviewed');
    const lleno = body.items.find((i: { category: string; title: string }) => i.category === 'albergue' && conSenal[0].startsWith(i.title.replace(/\s*\([^)]*\)$/, '')));
    const cambio = await app.api('POST', `/api/v1/intake/${lleno.id}/action`, {
      rol: 'coordinator', body: { action: 'update_status', operational_status: 'saturado', double_confirmed: true },
    });
    expect(cambio.status, cambio.texto).toBe(200);
    expect(await filas(), 'sin señal sigue la lista anterior').toEqual(conSenal);

    // Vuelve la señal: la lista se actualiza sola, y la copia también.
    await context.setOffline(false);
    await expect.poll(async () => (await filas())[0]).toBe(conSenal[1]);
    await expect(aviso).toBeHidden();
    await expect(albergues.first().getByRole('button')).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await buscarCerca();
    expect((await filas())[0]).toBe(conSenal[1]);
  });

  test('SIN-14 · No mostrar albergues de una copia vencida', async ({ page, context, abrir }) => {
    await page.clock.install();
    await abrir();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await abrir('donde-hay-ayuda');
    const lugares = page.getByRole('region', { name: 'Lugares a donde puedes ir' }).getByRole('listitem');
    const faltan = page.getByText('No pudimos cargar todos los lugares');
    await expect(lugares.first()).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText('Ves la última lista disponible')).toBeVisible();

    // Pasan más de 72 horas, primero con la página abierta y después al volver a abrirla.
    await page.clock.fastForward(73 * 3_600_000);
    for (const abierta of [true, false]) {
      if (!abierta) await page.reload();
      await expect(faltan).toBeVisible();
      await expect(lugares).toHaveCount(0);
      await expect(page.getByText('Ves la última lista disponible')).toBeHidden();
      await expect(page.getByText('Todavía no tenemos lugares confirmados')).toBeHidden();
      await expect(page.getByRole('main').getByRole('link', { name: 'Pedir ayuda' })).toBeVisible();
    }

    await context.setOffline(false);
    await expect(lugares.first()).toBeVisible();
    await expect(faltan).toBeHidden();
  });

  test('SIN-12 · Consultar albergues y necesidades sin señal', async ({ page, context, abrir }) => {
    await abrir('albergues');
    const albergue = page.getByRole('region', { name: 'Albergues', exact: true }).getByRole('listitem').first();
    await expect(albergue).toBeVisible();
    const resumen = await albergue.getByRole('heading', { level: 3 }).innerText();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
    await expect(albergue).toBeVisible();
    await expect(albergue.getByRole('heading', { level: 3 })).toHaveText(resumen, { useInnerText: true });
    await expect(albergue.getByRole('button')).toHaveCount(0);

    await page.getByRole('radio', { name: 'Lo que se necesita' }).check({ force: true });
    const necesidad = page.getByRole('region', { name: 'Lo que se necesita', exact: true }).getByRole('listitem').first();
    await expect(necesidad).toBeVisible();
    await expect(necesidad.getByRole('button')).toHaveCount(0);
  });
});
