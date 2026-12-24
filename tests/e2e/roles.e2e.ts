import { expect, test, type Page, type Rol } from './soporte/base.ts';
import { CENTRO, crearDonacion, crearEnvioMuro, crearPedido, crearSolicitudCentro, crearSolicitudDatos, NOMBRE_CENTRO, PRIVADO } from './soporte/datos.ts';
import type { Servidor } from './soporte/servidor.ts';

type Preparado = Record<'pedido' | 'envio' | 'centro' | 'solicitud' | 'folio', string>;
const PERMITE = {
  leerPedidos: ['GET', () => '/api/v1/quick-reports'],
  cambiarPedido: ['PATCH', (d) => `/api/v1/quick-reports/${d.pedido}`, { status: 'en_atencion' }],
  borrarPedido: ['DELETE', (d) => `/api/v1/quick-reports/${d.pedido}`],
  leerMuro: ['GET', () => '/api/v1/muro/equipo'],
  leerDerechos: ['GET', () => '/api/admin/lopdp/arco-requests'],
  verContacto: ['POST', (d) => `/api/v1/governance/entities/${d.centro}/contact`],
  aprobarCentro: ['PATCH', (d) => `/api/v1/governance/entities/${d.centro}/status`, { status: 'verificado' }],
  cambiarCentro: ['PATCH', () => `/api/v1/centers/${CENTRO}`, { accepted_types: ['agua'] }],
  asignarGestor: ['PUT', () => `/api/v1/centers/${CENTRO}/managers`, { account: 'nadie', assigned: true }],
  publicarAviso: ['POST', () => '/api/v1/bulletins', {}],
  avanzarDonacion: ['PATCH', (d) => `/api/v1/donations/${d.folio}/status`, { status: 'en_transito' }],
  leerRegistro: ['GET', () => '/api/v1/audit'],
  leerClaves: ['GET', () => '/api/v1/paquidermus/apps'],
} satisfies Record<string, [string, (d: Preparado) => string, object?]>;
type Accion = keyof typeof PERMITE;

const COORDINACION: Accion[] = ['leerPedidos', 'cambiarPedido', 'leerMuro', 'verContacto', 'aprobarCentro', 'cambiarCentro', 'asignarGestor', 'publicarAviso', 'avanzarDonacion', 'leerRegistro', 'leerClaves'];
const PUEDE: Record<Rol | 'visitante', Accion[]> = {
  visitante: [],
  super_admin: Object.keys(PERMITE) as Accion[],
  coordinator: COORDINACION,
  official_media: ['leerMuro', 'aprobarCentro', 'cambiarCentro', 'publicarAviso', 'avanzarDonacion', 'leerRegistro'],
  field_reporter: ['avanzarDonacion'],
  center_admin: [],
};

async function preparar(app: Servidor): Promise<Preparado> {
  const [pedido, envio, centro, solicitud, folio] = await Promise.all([
    crearPedido(app), crearEnvioMuro(app), crearSolicitudCentro(app), crearSolicitudDatos(app), crearDonacion(app),
  ]);
  return { pedido, envio, centro: centro.id, solicitud, folio };
}

/** Lo que responde el servidor si alguien se salta la pantalla. */
async function revisarServidor(app: Servidor, rol: Rol | 'visitante', datos: Preparado) {
  for (const [accion, [metodo, ruta, body]] of Object.entries(PERMITE) as [Accion, [string, (d: Preparado) => string, object?]][]) {
    const { status, texto, body: json } = await app.api(metodo, ruta(datos), { body, ...(rol !== 'visitante' && { rol }) });
    // Sin esto, una dirección mal escrita pasaría por buena: el servidor responde la página de la web.
    expect(json, `${accion} no llegó a la API`).not.toBeNull();
    if (PUEDE[rol].includes(accion)) expect([401, 403], `${rol} debería poder ${accion}: ${status} ${texto.slice(0, 200)}`).not.toContain(status);
    else {
      expect(status, `${rol} no debería poder ${accion}`).toBe(rol === 'visitante' ? 401 : 403);
      for (const dato of Object.values(PRIVADO)) expect(texto).not.toContain(dato);
    }
  }
}

interface Pantalla { pedidos: boolean; muro: boolean; derechos: boolean; campana: boolean; cola: boolean; contacto: boolean }
async function revisarPantalla(page: Page, abrir: (hash?: string) => Promise<void>, ve: Pantalla) {
  await abrir('reportes');
  await expect(page.getByRole('tab', { name: 'Datos personales' })).toHaveCount(ve.derechos ? 1 : 0);
  await expect(page.getByRole('banner').getByRole('button', { name: /pedidos de ayuda sin atender/i })).toHaveCount(ve.campana ? 1 : 0);
  const pedidos = page.getByRole('list', { name: 'Pedidos y reportes' });
  if (ve.pedidos) await expect(pedidos).toBeVisible();
  else {
    await expect(page.getByText('Los pedidos son privados')).toBeVisible();
    await expect(pedidos).toHaveCount(0);
  }
  await page.getByRole('tab', { name: 'Muro' }).click();
  if (ve.muro) await expect(page.getByRole('list', { name: 'Envíos' })).toContainText(PRIVADO.textoMuro);
  else {
    await expect(page.getByText('Entra para revisar el muro')).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(PRIVADO.textoMuro);
  }
  await abrir('solicitudes');
  const cola = page.getByRole('list', { name: 'Solicitudes por aprobar' });
  if (ve.cola) {
    // Con una sola solicitud, viene abierta.
    await expect(cola.getByRole('button', { name: NOMBRE_CENTRO })).toHaveAttribute('aria-expanded', 'true');
    await expect(cola.getByRole('button', { name: 'Aprobar' })).toBeVisible();
    await expect(cola.getByRole('button', { name: 'Ver el contacto' })).toHaveCount(ve.contacto ? 1 : 0);
  } else {
    await expect(page.getByRole('group', { name: 'Qué quieres hacer' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Por aprobar/ })).toHaveCount(0);
  }
  await page.getByRole('button', { name: /^Avisos/ }).click();
  await expect(page.getByRole('button', { name: 'Publicar aviso' })).toHaveCount(ve.cola ? 1 : 0);
}

const NADA: Pantalla = { pedidos: false, muro: false, derechos: false, campana: false, cola: false, contacto: false };

test('ROL-01 · Visitante', async ({ page, app, abrir }) => {
  const datos = await preparar(app);
  await revisarPantalla(page, abrir, NADA);
  await revisarServidor(app, 'visitante', datos);
});

test('ROL-02 · Administración', async ({ page, app, abrir, entrar }) => {
  const datos = await preparar(app);
  await entrar('super_admin');
  await revisarPantalla(page, abrir, { pedidos: true, muro: true, derechos: true, campana: true, cola: true, contacto: true });
  await revisarServidor(app, 'super_admin', datos);
});

test('ROL-03 · Coordinación', async ({ page, app, abrir, entrar }) => {
  const datos = await preparar(app);
  await entrar('coordinator');
  await revisarPantalla(page, abrir, { pedidos: true, muro: true, derechos: false, campana: true, cola: true, contacto: true });
  await revisarServidor(app, 'coordinator', datos);
});

test('ROL-04 · Medio verificado', async ({ page, app, abrir, entrar }) => {
  const datos = await preparar(app);
  await entrar('official_media');
  await revisarPantalla(page, abrir, { ...NADA, muro: true, cola: true });
  await revisarServidor(app, 'official_media', datos);
});

test('ROL-05 · Reportero de campo', async ({ page, app, abrir, entrar }) => {
  const datos = await preparar(app);
  await entrar('field_reporter');
  await revisarPantalla(page, abrir, NADA);
  await revisarServidor(app, 'field_reporter', datos);
});

test('ROL-06 · Gestor de centro', async ({ page, app, abrir, entrar }) => {
  const datos = await preparar(app);
  await entrar('center_admin');
  await revisarPantalla(page, abrir, NADA);
  await page.getByRole('button', { name: 'Mi centro' }).click();
  await expect(page.getByText('Todavía no tienes un centro asignado')).toBeVisible();
  await revisarServidor(app, 'center_admin', datos);
});
