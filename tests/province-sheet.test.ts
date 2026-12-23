import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildProvinceSheet, sheetToText, whatsAppUrl, type ProvinceSheetInput } from '../src/lib/provinceSheet.ts';

const NOW = new Date('2026-12-22T19:10:00-05:00');

const base: ProvinceSheetInput = {
  province: 'Manabí',
  now: NOW,
  siteUrl: 'https://app.ejemplo.org',
  centers: [
    {
      name: 'Punto Oficial · Chone',
      canton: 'Chone',
      address_line: 'Av. Marcos Aray Dueñas',
      operating_hours: 'Lunes a Domingo 08h00 a 18h00',
      operational_status: 'activo',
    },
    {
      name: 'Punto Oficial · Manta',
      canton: 'Manta',
      address_line: 'Barrio San Agustín',
      operating_hours: 'Lunes a Domingo 08h00 a 18h00',
      operational_status: 'saturado',
    },
  ],
  roads: [
    {
      title: 'Vía cerrada: E15 San Vicente – Canoa',
      status: 'en_evaluacion',
      alternateRoute: 'por Bahía',
      updatedAt: '2026-12-21T23:34:00-05:00',
    },
    {
      title: 'Desbordamiento: Montecristi – Portoviejo',
      status: 'reportado',
      alternateRoute: null,
      updatedAt: '2026-12-22T08:53:00-05:00',
    },
  ],
  alerts: [{ title: 'Ríos desbordados', level: 'roja', verified: true, updatedAt: '2026-12-22T08:47:00-05:00' }],
};

const text = (input: Partial<ProvinceSheetInput> = {}) => sheetToText(buildProvinceSheet({ ...base, ...input }));

describe('hoja por provincia', () => {
  it('empieza con la provincia, la hora de corte en Ecuador y el 911', () => {
    const [title, issued, blank, emergency] = text().split('\n');
    assert.equal(title, '*Ayuda en Manabí*');
    assert.equal(issued, 'Hoja del 22 dic, 19:10 (hora de Ecuador)');
    assert.equal(blank, '');
    assert.equal(emergency, '*Emergencias: llama al 911*');
  });

  it('cada vía y alerta lleva la fecha de su dato, y lo no confirmado se dice', () => {
    const sheet = text();
    assert.match(sheet, /• Vía cerrada: E15 San Vicente – Canoa\. Dato del 21 dic, 23:34\. Ruta alterna: por Bahía\./);
    assert.match(sheet, /• Desbordamiento: Montecristi – Portoviejo \(por confirmar\)\. Dato del 22 dic, 08:53\./);
    assert.match(sheet, /• Alerta Roja: Ríos desbordados\. Dato del 22 dic, 08:47\./);
  });

  it('los puntos llevan dirección y horario, y avisa si alguno está lleno', () => {
    const sheet = text();
    assert.match(sheet, /\*Puntos de donación \(2\)\*/);
    assert.match(sheet, /• Punto Oficial · Chone: Av\. Marcos Aray Dueñas\. Lunes a Domingo 08h00 a 18h00\./);
    assert.match(sheet, /• Punto Oficial · Manta \(lleno\): Barrio San Agustín\./);
  });

  it('agrega la ciudad solo si el nombre y la dirección no la dicen', () => {
    const [center] = base.centers;
    assert.match(text({ centers: [{ ...center, name: 'Casa Comunal' }] }), /• Casa Comunal: Av\. Marcos Aray Dueñas, Chone\./);
  });

  it('si las vías no cargaron no dice que estén libres', () => {
    const sheet = text({ roads: null, alerts: null });
    assert.match(sheet, /No pudimos consultar las vías\. No significa que estén abiertas\./);
    assert.match(sheet, /No pudimos consultar las alertas\./);
    assert.doesNotMatch(sheet, /No hay cierres/);
  });

  it('si no hay registros aclara que eso no descarta un riesgo', () => {
    const sheet = text({ roads: [], alerts: [], centers: [] });
    assert.match(sheet, /No hay cierres registrados\. Confirma el estado de la vía antes de viajar\./);
    assert.match(sheet, /No hay alertas registradas\. Eso no descarta un riesgo\./);
    assert.match(sheet, /Todavía no hay puntos registrados\./);
  });

  it('termina con el enlace para ver los datos al día', () => {
    assert.equal(text().split('\n').at(-1), 'La situación pudo cambiar. Datos al día: https://app.ejemplo.org');
  });

  it('el enlace de WhatsApp conserva tildes, saltos de línea y símbolos', () => {
    const url = new URL(whatsAppUrl(text()));
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.searchParams.get('text'), text());
  });
});
