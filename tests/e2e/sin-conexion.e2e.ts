import { expect, test, type Page } from './soporte/base.ts';
import { crearCentro, llenarPedido, NOMBRE_CENTRO, pedidos, PRIVADO, publicarAyuda } from './soporte/datos.ts';

const espera = (page: Page) => page.getByRole('region', { name: 'Lo que enviaste' });
const resultado = (page: Page) => page.locator('.pub-prose').filter({ has: page.getByRole('heading', { level: 1 }) });
const ENVIOS = '**/api/v1/quick-reports';

/** Lo que hay de verdad en el teléfono, sin pasar por la app. */
const enElTelefono = (page: Page) => page.evaluate(() => new Promise<Record<string, unknown>[]>((resolve, reject) => {
  const abrir = indexedDB.open('ayudaec-pendientes');
  abrir.onerror = () => reject(abrir.error);
  abrir.onsuccess = () => {
    const todos = abrir.result.transaction('pedidos').objectStore('pedidos').getAll();
    todos.onsuccess = () => {
      abrir.result.close();
      resolve(todos.result.map((r) => ({ key: r.key, cifrado: Boolean(r.sealed), enClaro: Boolean(r.payload), codigo: r.sent?.id })));
    };
  };
}));

async function pedirSinSenal(page: Page) {
  await page.context().setOffline(true);
  await llenarPedido(page, PRIVADO.detalle);
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lo guardamos en tu teléfono' })).toBeVisible();
  await expect(espera(page)).toContainText('Falta confirmar la entrega de tu pedido de ayuda');
  // El resultado y el aviso lo dicen igual de claro, y los dos permiten borrar ahí mismo.
  for (const donde of [resultado(page), espera(page)]) {
    await expect(donde).toContainText(/Una copia quedó en este teléfono/i);
    await expect(donde).toContainText(/enviará cuando vuelva la señal/);
    await expect(donde).toContainText('Cualquiera que use este navegador puede abrir esa copia.');
    await expect(donde.getByRole('button', { name: 'Borrar' })).toBeVisible();
  }
  await expect(page.getByRole('checkbox')).toHaveCount(0);
}

test('SIN-01 · Un pedido sin señal espera y sale solo', async ({ page, context, app, abrir }) => {
  // Se escribe con dos horas de atraso, como quien pasó ese rato sin señal
  const escrito = Date.now() - 2 * 3_600_000;
  await page.clock.install({ time: escrito });
  await abrir('ayuda');
  await pedirSinSenal(page);
  await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeVisible();
  expect(await pedidos(app)).toHaveLength(0);
  expect(await enElTelefono(page)).toMatchObject([{ cifrado: true, enClaro: false }]);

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
  const enviados: { idempotency_key: string; written_at?: string }[] = [];
  await page.route(ENVIOS, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    enviados.push(route.request().postDataJSON());
    if (perdidas) return route.fallback();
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
  expect(enviados.length).toBeGreaterThanOrEqual(2);
  expect(enviados[0].idempotency_key).toBeTruthy();
  // Solo la copia guardada lleva la hora del teléfono: lo que llega enseguida no debe parecer atrasado.
  expect(enviados[0].written_at).toBeUndefined();
  expect(enviados[1].written_at).toBeTruthy();
  for (const enviado of enviados.slice(1)) {
    expect(enviado).toMatchObject({ idempotency_key: enviados[0].idempotency_key, written_at: enviados[1].written_at });
  }
  await espera(page).getByRole('button', { name: 'Ya lo anoté' }).click();

  await abrir();
  await abrir('ayuda');
  await llenarPedido(page, 'Segundo pedido inventado');
  await page.getByRole('button', { name: 'Pedir ayuda' }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
  expect((await pedidos(app)).map((p) => p.details).sort()).toEqual(['Primer pedido inventado', 'Segundo pedido inventado']);
});

test('SIN-03 · Borrar un pedido que espera', async ({ page, context, app, abrir }) => {
  for (const donde of [espera(page), resultado(page)]) {
    await abrir();
    await abrir('ayuda');
    await pedirSinSenal(page);
    await donde.getByRole('button', { name: 'Borrar' }).click();
    await donde.getByRole('button', { name: 'No borrar' }).click();
    await donde.getByRole('button', { name: 'Borrar' }).click();
    await donde.getByRole('button', { name: 'Sí, borrar y detener reintentos' }).click();
    await expect(espera(page)).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Este envío ya no está guardado' })).toBeVisible();
    expect(await enElTelefono(page)).toEqual([]);
    await context.setOffline(false);
    await expect(page.getByText('Sin conexión. Ves lo último que se guardó.')).toBeHidden();
  }
  await abrir();
  await expect(espera(page)).toBeHidden();
  expect(await pedidos(app)).toHaveLength(0);
});

test('SIN-15 · Un pedido de la versión anterior se envía solo', async ({ page, app, abrir }) => {
  const saved_at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const payload = {
    kind: 'ayuda', topic: 'agua_comida', province: 'Manabí', place: PRIVADO.lugar, details: PRIVADO.detalle, phone: PRIVADO.telefono,
    photos: [], lopdp_consent_accepted: true, idempotency_key: 'clave-de-antes', written_at: saved_at,
  };
  // Lo que dejaba la versión anterior: la base en su versión 1 y el pedido sin cifrar.
  await page.route('**/antes.html', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>antes</h1>' }));
  await page.goto('/antes.html');
  await page.evaluate((item) => new Promise<void>((resolve, reject) => {
    const abrirla = indexedDB.open('ayudaec-pendientes', 1);
    abrirla.onupgradeneeded = () => abrirla.result.createObjectStore('pedidos', { keyPath: 'key' });
    abrirla.onerror = () => reject(abrirla.error);
    abrirla.onsuccess = () => {
      const tx = abrirla.result.transaction('pedidos', 'readwrite');
      tx.objectStore('pedidos').put(item);
      tx.oncomplete = () => { abrirla.result.close(); resolve(); };
    };
  }), { key: payload.idempotency_key, kind: 'ayuda', saved_at, payload });

  await page.route(ENVIOS, (route) => (route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()));
  await abrir();
  await expect(espera(page)).toContainText('Falta confirmar la entrega de tu pedido de ayuda');
  await expect(espera(page).getByRole('button', { name: /[Aa]utoriz/ })).toHaveCount(0);
  await expect.poll(() => enElTelefono(page)).toEqual([{ key: 'clave-de-antes', cifrado: true, enClaro: false }]);
  expect(await pedidos(app)).toHaveLength(0);

  await page.unroute(ENVIOS);
  await page.reload();
  await expect(espera(page)).toContainText('Tu pedido de ayuda ya llegó');
  const [pedido, ...otros] = await pedidos(app);
  expect(otros).toHaveLength(0);
  expect(pedido).toMatchObject({ idempotency_key: 'clave-de-antes', written_at: saved_at, details: PRIVADO.detalle });
});

test('SIN-16 · El teléfono no puede guardar la copia', async ({ page, app, abrir }) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.add = () => { throw new DOMException('Sin espacio', 'QuotaExceededError'); };
  });
  await abrir('ayuda');
  // El peor caso: el servidor sí lo recibió, pero el teléfono no lo sabe ni puede guardarlo.
  await page.route(ENVIOS, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await llenarPedido(page, PRIVADO.detalle);
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'este teléfono no pudo guardar una copia. No cierres esta página' })).toBeVisible();
  await expect(page.getByLabel('Cuéntanos más (opcional)')).toHaveValue(PRIVADO.detalle);
  await expect(espera(page)).toBeHidden();
  await page.unroute(ENVIOS);
  await page.getByRole('button', { name: 'Intentar otra vez' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
  expect(await pedidos(app), 'el segundo intento usa la misma clave').toHaveLength(1);
});

test('SIN-17 · Corregir un pedido rechazado', async ({ page, context, app, abrir, vigilante }) => {
  vigilante.permitir(/^422 POST \/api\/v1\/quick-reports$/);
  await abrir('ayuda');
  await pedirSinSenal(page);
  await page.route(ENVIOS, (route) => (route.request().method() === 'POST'
    ? route.fulfill({ status: 422, json: { error: 'Revisa el teléfono: le faltan o le sobran números.' } }) : route.fallback()));
  await context.setOffline(false);
  const rechazado = espera(page).getByText('No se pudo enviar tu pedido de ayuda');
  await expect(rechazado).toBeVisible();
  await espera(page).getByRole('button', { name: 'Corregir' }).click();
  await expect(page.getByLabel('Cuéntanos más (opcional)')).toHaveValue(PRIVADO.detalle);

  // Si la persona lo deja a medias, la copia sigue ahí.
  await abrir();
  await expect(rechazado).toBeVisible();
  await page.unroute(ENVIOS);
  await abrir('ayuda');
  await page.getByLabel('Cuéntanos más (opcional)').fill('Pedido inventado y corregido');
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
  await expect(espera(page)).toBeHidden();
  expect((await pedidos(app)).map((p) => p.details)).toEqual(['Pedido inventado y corregido']);
});

test('SIN-18 · Un pedido con señal no parece atrasado', async ({ page, app, abrir, entrar, otraPersona }) => {
  // El reloj del teléfono va dos días atrasado.
  await page.clock.install({ time: Date.now() - 2 * 86_400_000 });
  await abrir('ayuda');
  await llenarPedido(page, PRIVADO.detalle);
  await page.getByRole('button', { name: 'Pedir ayuda' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Guardamos tu pedido' })).toBeVisible();
  const [pedido] = await pedidos(app);
  expect(pedido.written_at).toBeUndefined();

  const equipo = await otraPersona();
  await entrar('coordinator', equipo);
  await abrir('reportes', equipo);
  const fila = equipo.getByRole('list', { name: 'Pedidos y reportes' }).getByRole('listitem').first();
  await expect(fila).toContainText(PRIVADO.detalle);
  await expect(fila).not.toContainText(/escrito el|Se escribió el/);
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

  test('SIN-04 · El pedido sigue ahí días después', async ({ page, context, app, abrir, entrar, otraPersona }) => {
    const escrito = Date.now() - 5 * 86_400_000;
    await context.clock.install({ time: escrito });
    await abrir('ayuda');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await pedirSinSenal(page);
    await page.close();

    // Cinco días después, todavía sin señal.
    await context.clock.setSystemTime(Date.now());
    const nueva = await context.newPage();
    await abrir('', nueva);
    expect(Math.abs(await nueva.evaluate(() => Date.now()) - Date.now()), 'el teléfono está en la fecha de hoy').toBeLessThan(60_000);
    await expect(espera(nueva)).toContainText('Falta confirmar la entrega de tu pedido de ayuda');
    expect(await enElTelefono(nueva)).toMatchObject([{ cifrado: true, enClaro: false }]);
    expect(await pedidos(app)).toHaveLength(0);

    await context.setOffline(false);
    await expect(espera(nueva)).toContainText('Tu pedido de ayuda ya llegó');
    const [pedido, ...otros] = await pedidos(app);
    expect(otros).toHaveLength(0);
    expect(pedido).toMatchObject({ details: PRIVADO.detalle, phone: PRIVADO.telefono });
    expect(Math.abs(Date.parse(pedido.written_at) - escrito)).toBeLessThan(120_000);
    expect(await enElTelefono(nueva), 'del contenido no queda copia').toMatchObject([{ cifrado: false, enClaro: false, codigo: pedido.id }]);
    // El código sigue ahí tres días después, hasta que la persona lo anota.
    await context.clock.setSystemTime(Date.now() + 3 * 86_400_000);
    await abrir('', nueva);
    await expect(espera(nueva)).toContainText(pedido.id);
    await espera(nueva).getByRole('button', { name: 'Ya lo anoté' }).click();
    await expect(espera(nueva)).toBeHidden();
    expect(await enElTelefono(nueva)).toEqual([]);

    const equipo = await otraPersona();
    await entrar('coordinator', equipo);
    await abrir('reportes', equipo);
    const fila = equipo.getByRole('list', { name: 'Pedidos y reportes' }).getByRole('listitem').first();
    // Sin abrir la fila ya se ve que no es de hoy.
    await expect(fila.locator('.adm-row__head').first()).toContainText(/, escrito el \d+ /);
    await expect(fila).toContainText('Llegó después: confirma si todavía hace falta.');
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
