import { expect, test, type Page } from './soporte/base.ts';
import { crearCentro, llenarPedido, NOMBRE_CENTRO, pedidos, PRIVADO, publicarAyuda, subirFoto } from './soporte/datos.ts';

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

/** Espera a que el teléfono quede listo para abrir la web sin señal y para cerrar pedidos. */
const lista = (page: Page) => page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller && localStorage.getItem('ayudaec_relevo_llave')));
const lleva = (page: Page) => page.getByRole('region', { name: 'Pedidos que llevas' });

/** Lo que leería la cámara de otro teléfono. */
async function mostrarCodigo(page: Page): Promise<string> {
  await espera(page).getByRole('button', { name: 'Que otra persona lo lleve' }).click();
  await expect(page.getByRole('heading', { name: 'Pide que escaneen este código' })).toBeVisible();
  return (await page.getByRole('img', { name: 'Código QR de tu pedido' }).getAttribute('data-link'))!;
}

test('SIN-07 · Lleva un pedido quien nunca había abierto la web', async ({ page, app, abrir, otraPersona }) => {
  await abrir('ayuda');
  await page.waitForLoadState('networkidle');
  await pedirSinSenal(page);
  // Sin la app instalada, lo que dibuja el código tuvo que descargarse antes de perder la señal
  const codigo = await mostrarCodigo(page);

  const lancha = await otraPersona();
  await lancha.context().setOffline(true);
  await lancha.goto(codigo).catch(() => {});
  await lancha.context().setOffline(false);
  // La pestaña conserva el enlace: basta cargarla otra vez con señal
  await lancha.goto(codigo);
  await lancha.getByRole('button', { name: 'Llevar el pedido' }).click();
  await expect(lleva(lancha)).toContainText('Entregaste 1 pedido de ayuda');
  expect(await pedidos(app)).toHaveLength(1);
});

test('SIN-08 · Dejar de llevar un pedido', async ({ page, app, abrir, otraPersona }) => {
  await abrir('ayuda');
  await page.waitForLoadState('networkidle');
  await pedirSinSenal(page);
  const codigo = await mostrarCodigo(page);

  const vecina = await otraPersona();
  await abrir('', vecina);
  // Un código cortado se nota en el momento, cuando todavía se puede escanear otra vez
  await abrir(codigo.split('#')[1].slice(0, -20), vecina);
  await expect(vecina.getByRole('heading', { level: 1, name: 'El código está incompleto' })).toBeVisible();

  await abrir(codigo.split('#')[1], vecina);
  await vecina.context().setOffline(true);
  await vecina.getByRole('button', { name: 'Llevar el pedido' }).click();
  await expect(lleva(vecina)).toContainText('Llevas 1 pedido de ayuda de otra persona');
  await lleva(vecina).getByRole('button', { name: 'Dejar de llevar' }).click();
  await lleva(vecina).getByRole('button', { name: 'Seguir llevando' }).click();
  await lleva(vecina).getByRole('button', { name: 'Dejar de llevar' }).click();
  await lleva(vecina).getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(lleva(vecina)).toBeHidden();
  await vecina.context().setOffline(false);
  await abrir('', vecina);
  await expect(lleva(vecina)).toBeHidden();
  expect(await pedidos(app)).toHaveLength(0);
});

test.describe('con el relevo sin configurar', () => {
  test.use({ entorno: { RELAY_PRIVATE_KEY: '' } });

  test('SIN-09 · Sin configurar, el relevo no se ofrece', async ({ page, abrir }) => {
    const llave = page.waitForResponse((r) => r.url().endsWith('/api/v1/relevo'));
    await abrir('ayuda');
    await llave;
    await expect(page.getByText('¿Sin señal?')).toHaveCount(0);
    await pedirSinSenal(page);
    await expect(espera(page).getByRole('button', { name: 'Enviar ahora' })).toBeVisible();
    await expect(espera(page).getByRole('button', { name: 'Que otra persona lo lleve' })).toBeHidden();
    await page.context().setOffline(false);
    await abrir('relevo');
    await expect(page.getByText('Todavía no está disponible')).toBeVisible();
    await expect(page.getByRole('main').getByRole('list')).toHaveCount(0);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Llevar pedidos desde zonas sin señal' })).toBeHidden();
  });
});

test.describe('con el servidor sin espacio para fotos', () => {
  test.use({ entorno: { UPLOADS_MAX_MB: '0.00001' } });

  test('SIN-15 · El equipo sabe qué fotos no se pudieron guardar', async ({ page, context, app, abrir, entrar, otraPersona }) => {
    const vecina = await otraPersona();
    await abrir('ayuda');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await llenarPedido(page, PRIVADO.detalle);
    await subirFoto(page);
    await expect(page.getByRole('img', { name: /Foto 1/ })).toBeVisible();
    await page.getByRole('button', { name: 'Pedir ayuda' }).click();
    await vecina.goto(await mostrarCodigo(page));
    await vecina.getByRole('button', { name: 'Llevar el pedido' }).click();
    await expect(lleva(vecina)).toContainText('Entregaste 1 pedido de ayuda');

    const equipo = await otraPersona();
    await entrar('coordinator', equipo);
    await abrir('reportes', equipo);
    const bandeja = equipo.getByRole('main');
    await expect(bandeja).toContainText('Falta 1 foto: se completará si el teléfono original recupera la señal.');

    // El teléfono original recupera la señal y envía la foto, pero no hay dónde guardarla.
    await context.setOffline(false);
    await expect(espera(page)).toContainText('Tu pedido de ayuda ya llegó');
    expect((await pedidos(app))[0].photos).toHaveLength(0);
    await equipo.reload();
    await expect(bandeja).toContainText('Falta 1 foto: llegó, pero no se pudo guardar. Pídela al llamar.');
    await expect(bandeja).not.toContainText('se completará');
    await expect(bandeja).toContainText('Llegó el texto completo, pero no las fotos');
  });
});

test('SIN-11 · Saber cómo pedir ayuda sin señal', async ({ page, context, abrir }) => {
  const explica = page.getByRole('group').filter({ hasText: 'Otra persona puede llevar tu pedido' });
  const pasos = explica.getByRole('listitem');
  await abrir('reportar');
  await expect(page.getByRole('heading', { level: 1, name: 'Reportar' })).toBeVisible();
  await expect(explica).toHaveCount(0);

  // Con señal sale plegada: no aleja el formulario.
  await abrir('ayuda');
  await expect(explica).toBeVisible();
  await expect(pasos.first()).toBeHidden();
  await page.getByText('¿Sin señal? Otra persona puede llevar tu pedido').click();
  await expect(pasos).toHaveText([/«Pedir ayuda»/, /«Que otra persona lo lleve»/, /cámara de su teléfono/]);
  await expect(explica).toContainText('no puede leer tu pedido');

  // Quien entra sin señal la ve abierta. Lo que dice tiene que pasar de verdad, con los mismos nombres.
  await abrir();
  await context.setOffline(true);
  await page.getByRole('navigation', { name: 'Qué quieres hacer' }).getByRole('link', { name: /^Necesito ayuda/ }).click();
  await expect(pasos.first()).toBeVisible();
  await pedirSinSenal(page);
  await mostrarCodigo(page);
  await context.setOffline(false);
});

test.describe('con la app instalada en el teléfono', () => {
  test.use({ serviceWorkers: 'allow' });

  test('SIN-06 · Otra persona saca un pedido de una zona sin señal', async ({ page, context, app, abrir, entrar, otraPersona }) => {
    const largo = `${PRIVADO.detalle}. ${'Somos varias familias en la casa comunal. '.repeat(22)}Fin del texto.`;
    const vecina = await otraPersona({ instalada: true });
    await abrir('relevo', vecina);
    await expect(vecina.getByRole('heading', { level: 1, name: 'Lleva pedidos de ayuda' })).toBeVisible();
    await abrir();
    await Promise.all([lista(page), lista(vecina)]);

    // Las dos se quedan sin señal. Una escribe; la otra escanea el código y se lo lleva.
    await vecina.context().setOffline(true);
    await context.setOffline(true);
    await abrir('ayuda');
    await llenarPedido(page, largo);
    await subirFoto(page);
    await expect(page.getByRole('img', { name: /Foto 1/ })).toBeVisible();
    await page.getByRole('button', { name: 'Pedir ayuda' }).click();
    await expect(espera(page)).toContainText('Tu pedido de ayuda todavía no se envió');
    const codigo = await mostrarCodigo(page);
    await expect(page.getByText('En el código no caben las fotos ni una parte de lo que escribiste.')).toBeVisible();

    await vecina.goto(codigo);
    await expect(vecina.getByRole('heading', { level: 1, name: '¿Llevas este pedido de ayuda?' })).toBeVisible();
    await vecina.getByRole('button', { name: 'Llevar el pedido' }).click();
    await expect(lleva(vecina)).toContainText('Llevas 1 pedido de ayuda de otra persona');
    expect(vecina.url(), 'el pedido no queda en la dirección').toMatch(/#relevo$/);
    const guardado = await vecina.evaluate(() => JSON.stringify(localStorage) + document.body.innerText);
    for (const privado of [PRIVADO.telefono, PRIVADO.lugar, PRIVADO.detalle]) expect(guardado).not.toContain(privado);
    expect(await pedidos(app)).toHaveLength(0);

    // Cierra la web, viaja y la abre otra vez donde hay señal.
    await vecina.goto('about:blank');
    await vecina.context().setOffline(false);
    await abrir('', vecina);
    await expect(lleva(vecina)).toContainText('Entregaste 1 pedido de ayuda');
    const [corto, ...otros] = await pedidos(app);
    expect(otros).toHaveLength(0);
    expect(corto).toMatchObject({ phone: PRIVADO.telefono, place: PRIVADO.lugar, relayed: { photos: 1, cut: true }, photos: [] });
    await expect(lleva(vecina)).not.toContainText(corto.id);
    await lleva(vecina).getByRole('button', { name: 'Entendido' }).click();
    await expect(lleva(vecina)).toBeHidden();

    // El equipo ve que lo trajo otra persona y qué falta.
    const equipo = await otraPersona();
    await entrar('coordinator', equipo);
    await abrir('reportes', equipo);
    await expect(equipo.getByRole('main')).toContainText('Lo trajo otra persona en su teléfono. Falta 1 foto y el texto está recortado');

    // Días después, el teléfono original recupera la señal: completa el mismo pedido.
    await context.setOffline(false);
    await expect(espera(page)).toContainText('Tu pedido de ayuda ya llegó');
    await expect(espera(page)).toContainText(corto.id);
    const [completo, ...mas] = await pedidos(app);
    expect(mas).toHaveLength(0);
    expect(completo).toMatchObject({ id: corto.id, details: largo });
    expect(completo.photos).toHaveLength(1);
    expect(completo.relayed).toBeUndefined();
  });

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
