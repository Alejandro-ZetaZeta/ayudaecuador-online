import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page } from 'playwright/test';
import type { Servidor } from './servidor.ts';

/** Una imagen que el navegador puede abrir y achicar, como la de un teléfono. */
export const FOTO = path.resolve(import.meta.dirname, '../../../public/pwa-192x192.png');
const FOTO_URL = `data:image/png;base64,${fs.readFileSync(FOTO).toString('base64')}`;

/** Todo inventado. Los teléfonos y correos no son de nadie. */
export const PRIVADO = {
  telefono: '0990000111',
  detalle: 'Detalle reservado del pedido',
  lugar: 'Junto a la escuela inventada',
  contactoCentro: '0990000222',
  representante: 'Renata Representante',
  contactoDonante: 'donante@example.invalid',
  contactoVoluntario: 'voluntaria@example.invalid',
  contactoFamiliar: 'familiar@example.invalid',
  detalleSecreto: 'Apodo reservado Colibrí',
  correoDerechos: 'titular@example.invalid',
  textoDerechos: 'Quiero que borren mis datos inventados',
  textoMuro: 'Entrega que nadie ha revisado todavía',
} as const;
/** Centro oficial que ya viene con la app. */
export const CENTRO = 'mtdh-pichincha-quito-norte';

async function crear(app: Servidor, ruta: string, body: object) {
  const res = await app.api('POST', ruta, { body });
  expect(res.status, `${ruta}: ${res.texto}`).toBe(201);
  return res.body;
}

export const crearPedido = async (app: Servidor, cambios: object = {}): Promise<string> => (await crear(app, '/api/v1/quick-reports', {
  kind: 'ayuda', topic: 'agua_comida', province: 'Manabí', place: PRIVADO.lugar, details: PRIVADO.detalle, phone: PRIVADO.telefono,
  photos: [FOTO_URL], lopdp_consent_accepted: true, idempotency_key: crypto.randomUUID(), ...cambios,
})).id;

export const crearReporte = (app: Servidor, cambios: object = {}) => crearPedido(app, { kind: 'reporte', topic: 'via_cerrada', ...cambios });

export const crearEnvioMuro = async (app: Servidor, cambios: object = {}): Promise<string> => (await crear(app, '/api/v1/muro', {
  kind: 'gente', text: PRIVADO.textoMuro, province: 'Manabí', place: 'Manta', photos: [FOTO_URL], consent: true, may_publish: true,
  idempotency_key: crypto.randomUUID(), ...cambios,
})).id;

export const NOMBRE_CENTRO = 'Parroquia Inventada San Mateo';
export const crearSolicitudCentro = async (app: Servidor, cambios: object = {}): Promise<{ id: string; code: string }> => (await crear(app, '/api/v1/governance/entities', {
  name: NOMBRE_CENTRO, ruc_or_id: '1710034065', province: 'Manabí', canton: 'Manta', address_line: 'Calle Inventada 13',
  latitude: -0.95, longitude: -80.72, representative_name: PRIVADO.representante, private_contact: PRIVADO.contactoCentro, lopdp_consent_accepted: true,
  center: { entity_type: 'iglesia', operating_hours: '8:00 a 17:00', accepted_types: ['agua', 'alimentos'], evidence_note: '' }, ...cambios,
})).entity;

/** Un centro ya aprobado y visible para todos. Devuelve su dirección corta. */
export async function crearCentro(app: Servidor, nombre = NOMBRE_CENTRO): Promise<string> {
  const { id } = await crearSolicitudCentro(app, { name: nombre });
  expect((await app.api('PATCH', `/api/v1/governance/entities/${id}/status`, { rol: 'coordinator', body: { status: 'verificado' } })).status).toBe(200);
  const { body } = await app.api('GET', '/api/public/centers');
  return body.centers.find((c: { name: string }) => c.name === nombre).slug;
}

/** El centro empieza a salir en «Dónde hay ayuda». */
export async function publicarAyuda(app: Servidor, slug: string, cambios: object = {}) {
  const { status, texto } = await app.api('PATCH', `/api/v1/centers/${slug}`, {
    rol: 'coordinator', body: { gives: { types: ['agua', 'comida'], hours: 'Todos los días, de 9:00 a 13:00', notes: 'Lleva tu botellón inventado.', ...cambios } },
  });
  expect(status, texto).toBe(200);
}

export const crearDonacion = async (app: Servidor, cambios: object = {}): Promise<string> => (await crear(app, '/api/v1/donations', {
  actor_type: 'persona', donor_contact: PRIVADO.contactoDonante, intent: 'donar_insumos', category: 'agua', item_description: 'Agua embotellada inventada',
  quantity: '12 cajas', origin_province: 'Pichincha', target_center_slug: CENTRO, lopdp_consent_accepted: true, ...cambios,
})).donation.folio;

export const crearSolicitudDatos = async (app: Servidor): Promise<string> => (await crear(app, '/api/public/lopdp/arco-requests', {
  right_type: 'eliminacion', subject_scope: 'citizen_report', requester_name: 'Tito Titular', requester_email: PRIVADO.correoDerechos,
  details: PRIVADO.textoDerechos, lopdp_consent_accepted: true,
})).folio;

export const crearVoluntaria = async (app: Servidor) => (await crear(app, '/api/v1/volunteers', {
  full_name: 'Violeta Voluntaria', province: 'Manabí', canton: 'Manta', availability: 'inmediata', skills: ['logistica'],
  private_contact: PRIVADO.contactoVoluntario, lopdp_consent_accepted: true, idempotency_key: crypto.randomUUID(),
})).volunteer as { id: string; code: string };

export const crearPersona = async (app: Servidor, cambios: object = {}) => (await crear(app, '/api/v2/reunification/cases', {
  subject_kind: 'person', direction: 'missing', is_minor: false, full_name: 'Bruno Buscado', physical_description: 'Alto, cabello corto y negro',
  province: 'Manabí', canton: 'Manta', last_seen_zone: 'Terminal', last_seen_at: '2026-12-20', reporter_name: 'Fabiola Familiar',
  reporter_contact: PRIVADO.contactoFamiliar, private_verification_detail: PRIVADO.detalleSecreto, lopdp_consent_accepted: true, ...cambios,
})).case as { id: string; case_code: string };

export const pedidos = async (app: Servidor) => (await app.api('GET', '/api/v1/quick-reports', { rol: 'coordinator' })).body.reports as Record<string, any>[];

/** Elige una foto con el botón que usa la gente. */
export async function subirFoto(page: Page) {
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /^Elegir/ }).click(),
  ]);
  await selector.setFiles(FOTO);
}

export async function llenarPedido(page: Page, detalle = '') {
  await page.getByRole('radio', { name: 'Agua o comida' }).check({ force: true });
  await page.getByLabel('Provincia', { exact: true }).selectOption('Manabí');
  await page.getByLabel('Lugar', { exact: true }).fill(PRIVADO.lugar);
  if (detalle) await page.getByLabel('Cuéntanos más (opcional)').fill(detalle);
  await page.getByLabel('Tu teléfono', { exact: true }).fill(PRIVADO.telefono);
  await page.getByRole('checkbox', { name: /^Acepto que usen mis datos/ }).check();
}
