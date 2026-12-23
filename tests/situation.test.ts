import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  STALE_AFTER_HOURS,
  directionsUrl,
  filterByProvince,
  formatUpdatedAt,
  isOpenNow,
  latestUpdate,
  parseAlerts,
  parseRoads,
  roadStaleNotice,
  savedCopyDate,
  staleNotice,
} from '../src/lib/situation.ts';
import { listIntakeItems } from '../server/intakeStore.ts';
import { OFFICIAL_ASAMBLEA_CENTERS } from '../src/data/officialAsambleaCenters.ts';
import { OFFICIAL_MTDH_CENTERS } from '../src/data/officialMtdhCenters.ts';

// Respuestas reales capturadas de GET /api/v1/emergencies y GET /api/v1/infrastructure (corte 2026-12-22)
const REAL_EMERGENCIES_PAYLOAD = {
  count: 5,
  active_count: 5,
  emergencies: [
    {
      id: 'emg_seed_v-14',
      code: 'EMG-EC-2026-SNGR23',
      title: 'Balance nacional: 23 ríos desbordados y 29 en aumento',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'activa_verificada',
      provinces: ['Manabí', 'Los Ríos', 'Guayas', 'Esmeraldas', 'Santa Elena', 'El Oro'],
      cantons: '23 ríos desbordados y 29 en aumento (balance nacional)',
      issuing_org: 'SNGR / Diario Expreso',
      summary:
        'Hasta el 21-12: 86 fallecidos, 86 heridos, 310.691 impactados, 80.174 viviendas afectadas y 324 destruidas.',
      event_date: '2026-12-22',
      sources: [
        {
          label: 'Diario Expreso',
          url: 'https://x.com/Expresoec/status/2135371679320707113',
          added_at: '2026-12-22T08:47:00-05:00',
        },
      ],
      recommended_categories: ['agua', 'alimentos', 'medicina', 'albergue', 'logistica'],
      submitted_by_role: 'curated_seed',
      validated_by_role: 'official_source_seed',
      validation_note: 'Registro curado del corte El Niño 2026 (22 dic 2026 09:30 UTC-5).',
      created_at: '2026-12-22T08:47:00-05:00',
      updated_at: '2026-12-22T08:47:00-05:00',
    },
    {
      id: 'emg_seed_v-09',
      code: 'EMG-EC-2026-RIODAULE',
      title: 'Río Daule supera umbral crítico (9,77 m)',
      category: 'inundaciones',
      alert_level: 'naranja',
      status: 'en_monitoreo',
      provinces: ['Guayas'],
      cantons: 'Santa Lucía (río Daule 9,77 m)',
      issuing_org: 'Última Hora Ecuador',
      summary: 'Desbordamiento reportado en zonas bajas de Santa Lucía, Guayas.',
      event_date: '2026-12-22',
      sources: [
        {
          label: 'Última Hora Ecuador',
          url: 'https://x.com/UltimaHoraEC_/status/2135356714547372274',
          added_at: '2026-12-22T07:48:00-05:00',
        },
      ],
      recommended_categories: ['agua', 'alimentos', 'albergue', 'saneamiento'],
      submitted_by_role: 'curated_seed',
      validated_by_role: null,
      validation_note: 'Registro curado del corte El Niño 2026 (22 dic 2026 09:30 UTC-5).',
      created_at: '2026-12-22T07:48:00-05:00',
      updated_at: '2026-12-22T07:48:00-05:00',
    },
    {
      id: 'emg_seed_v-08',
      code: 'EMG-EC-2026-RIOBURRO',
      title: 'Desbordamiento del río Burro y crecida del río Manta',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'en_monitoreo',
      provinces: ['Manabí'],
      cantons: 'Manta (río Burro / río Manta)',
      issuing_org: 'Alcaldía de Manta / Última Hora Ecuador',
      summary:
        'Sirenas en la madrugada del 22-12; Alcaldía de Manta pidió evacuar zonas bajas hacia lugares altos y seguros.',
      event_date: '2026-12-22',
      sources: [
        {
          label: 'Última Hora Ecuador',
          url: 'https://x.com/UltimaHoraEC_/status/2135335356593512803',
          added_at: '2026-12-22T06:23:00-05:00',
        },
      ],
      recommended_categories: ['rescate', 'albergue', 'agua', 'ropa'],
      submitted_by_role: 'curated_seed',
      validated_by_role: null,
      validation_note: 'Registro curado del corte El Niño 2026 (22 dic 2026 09:30 UTC-5).',
      created_at: '2026-12-22T06:23:00-05:00',
      updated_at: '2026-12-22T06:23:00-05:00',
    },
    {
      id: 'emg_seed_v-01',
      code: 'EMG-EC-2026-INAMHI94',
      title: 'Advertencia INAMHI N.º 94 por lluvias',
      category: 'inundaciones',
      alert_level: 'naranja',
      status: 'activa_verificada',
      provinces: ['Esmeraldas', 'Manabí', 'Santa Elena'],
      cantons: 'Esmeraldas, Manabí, Santa Elena, El Carmen y Flavio Alfaro',
      issuing_org: 'INAMHI',
      summary:
        'Lluvias moderadas a fuertes en Esmeraldas, Manabí, Santa Elena, El Carmen y Flavio Alfaro. Vigente hasta el viernes 25-12 a las 16:00.',
      event_date: '2026-12-22',
      sources: [
        {
          label: 'INAMHI',
          url: 'https://x.com/inamhi_ec/status/2135305239750176936',
          added_at: '2026-12-22T04:23:00-05:00',
        },
      ],
      recommended_categories: ['agua', 'albergue', 'saneamiento', 'ropa'],
      submitted_by_role: 'curated_seed',
      validated_by_role: 'official_source_seed',
      validation_note: 'Registro curado del corte El Niño 2026 (22 dic 2026 09:30 UTC-5).',
      created_at: '2026-12-22T04:23:00-05:00',
      updated_at: '2026-12-22T04:23:00-05:00',
    },
    {
      id: 'emg_seed_v-02',
      code: 'EMG-EC-2026-COENAC',
      title: 'COE Nacional: lluvias intensas + pleamar',
      category: 'inundaciones',
      alert_level: 'roja',
      status: 'activa_verificada',
      provinces: ['Guayas', 'El Oro', 'Los Ríos', 'Manabí', 'Esmeraldas'],
      cantons: 'Perfil costero y zonas bajas',
      issuing_org: 'COE Nacional',
      summary: 'Alerta de mayor riesgo en Guayas, El Oro, Los Ríos, Manabí y Esmeraldas.',
      event_date: '2026-12-21',
      sources: [
        {
          label: 'COE Nacional',
          url: 'https://x.com/CoeNacional_Ec/status/2135200382691287106',
          added_at: '2026-12-21T21:26:00-05:00',
        },
      ],
      recommended_categories: ['rescate', 'agua', 'alimentos', 'medicina', 'albergue'],
      submitted_by_role: 'curated_seed',
      validated_by_role: 'official_source_seed',
      validation_note: 'Registro curado del corte El Niño 2026 (22 dic 2026 09:30 UTC-5).',
      created_at: '2026-12-21T21:26:00-05:00',
      updated_at: '2026-12-21T21:26:00-05:00',
    },
  ],
};

const REAL_INFRASTRUCTURE_PAYLOAD = {
  count: 7,
  reports: [
    {
      id: 'inf_seed_v-03',
      folio: 'INF-EC-2026-V03',
      idempotency_key: 'seed_v-03',
      category: 'via_colapsada',
      title: 'Vía cerrada: Alóag – Santo Domingo km 83',
      description:
        'Cerrada por deslizamientos de tierra según ECU 911 Portoviejo. Ruta alterna: Las Mercedes – Los Bancos; Calacalí – La Independencia. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'critica',
      province: 'Santo Domingo de los Tsáchilas',
      canton: 'km 83',
      latitude: -0.415,
      longitude: -78.891,
      address_reference: 'Alóag – Santo Domingo km 83',
      source_uri: 'https://x.com/ECU911PVO/status/2135340700812099884',
      evidence_url: 'https://x.com/ECU911PVO/status/2135340700812099884',
      evidence_sha256: null,
      status: 'en_evaluacion',
      assigned_entity: 'ECU 911 Portoviejo / MIT',
      source_mode: 'online',
      created_at: '2026-12-22T06:44:00-05:00',
      updated_at: '2026-12-22T06:44:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-05',
      folio: 'INF-EC-2026-V05',
      idempotency_key: 'seed_v-05',
      category: 'via_colapsada',
      title: 'Vía cerrada: E15 San Vicente – Canoa (Briceño)',
      description:
        'Agua acumulada sobre el puente del río Napo. Reporte del 22-12 09:26 indicó nuevo cierre. Ruta alterna: E15 Canoa – Jama. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'critica',
      province: 'Manabí',
      canton: 'Briceño',
      latitude: -0.525,
      longitude: -80.422,
      address_reference: 'E15 San Vicente – Canoa',
      source_uri: 'https://x.com/MIT_Ecuador/status/2135232432945430605',
      evidence_url: 'https://x.com/MIT_Ecuador/status/2135232432945430605',
      evidence_sha256: null,
      status: 'en_evaluacion',
      assigned_entity: 'Ministerio de Infraestructura y Transporte',
      source_mode: 'online',
      created_at: '2026-12-21T23:34:00-05:00',
      updated_at: '2026-12-21T23:34:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-06',
      folio: 'INF-EC-2026-V06',
      idempotency_key: 'seed_v-06',
      category: 'via_colapsada',
      title: 'Vía cerrada: Ruta del Spondylus (Colonche)',
      description:
        'ECU 911 Coordinación Zonal 5-8 reporta cierre a la altura de la comuna Colonche. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'alta',
      province: 'Santa Elena',
      canton: 'Colonche',
      latitude: -2.022,
      longitude: -80.684,
      address_reference: 'Ruta del Spondylus',
      source_uri: 'https://x.com/ecu911sambo/status/2135336663857385916',
      evidence_url: 'https://x.com/ecu911sambo/status/2135336663857385916',
      evidence_sha256: null,
      status: 'en_evaluacion',
      assigned_entity: 'ECU 911 Zonal 5-8',
      source_mode: 'online',
      created_at: '2026-12-22T06:28:00-05:00',
      updated_at: '2026-12-22T06:28:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-07',
      folio: 'INF-EC-2026-V07',
      idempotency_key: 'seed_v-07',
      category: 'via_colapsada',
      title: 'Cierre temporal: Guaranda – Balsapamba',
      description:
        'Cerrada desde las 07:00 del 22-12 en el tramo San Miguel – Balsapamba por limpieza. Ruta alterna: Echeandía – Guaranda. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'alta',
      province: 'Bolívar',
      canton: 'San Miguel',
      latitude: -1.735,
      longitude: -79.138,
      address_reference: 'Guaranda – Balsapamba',
      source_uri: 'https://x.com/MIT_Ecuador/status/2135209157447799054',
      evidence_url: 'https://x.com/MIT_Ecuador/status/2135209157447799054',
      evidence_sha256: null,
      status: 'en_evaluacion',
      assigned_entity: 'Ministerio de Infraestructura y Transporte',
      source_mode: 'online',
      created_at: '2026-12-21T22:01:00-05:00',
      updated_at: '2026-12-21T22:01:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-10',
      folio: 'INF-EC-2026-V10',
      idempotency_key: 'seed_v-10',
      category: 'puente_afectado',
      title: 'Puente Gemelo cerrado y vía Babahoyo – Jujan inundada',
      description:
        'Acumulaciones de 61 y 77 cm de agua; daño de ~100 m hacia La Unión por río Caracol. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'critica',
      province: 'Los Ríos',
      canton: 'Babahoyo',
      latitude: -1.816,
      longitude: -79.535,
      address_reference: 'Puente Gemelo / vía Babahoyo – Jujan',
      source_uri: 'https://x.com/TiempoRealEC/status/2135364872594448601',
      evidence_url: 'https://x.com/TiempoRealEC/status/2135364872594448601',
      evidence_sha256: null,
      status: 'reportado',
      assigned_entity: 'ECU 911 / SNGR Los Ríos',
      source_mode: 'online',
      created_at: '2026-12-22T08:20:00-05:00',
      updated_at: '2026-12-22T08:20:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-11',
      folio: 'INF-EC-2026-V11',
      idempotency_key: 'seed_v-11',
      category: 'via_colapsada',
      title: 'Desbordamiento de quebrada: Montecristi – Portoviejo',
      description:
        'Congestión vehicular pasando Duragas por lluvias de la madrugada. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'media',
      province: 'Manabí',
      canton: 'Montecristi',
      latitude: -1.049,
      longitude: -80.597,
      address_reference: 'Montecristi – Portoviejo (Duragas)',
      source_uri: 'https://x.com/noticias_oromar/status/2135373271063568598',
      evidence_url: 'https://x.com/noticias_oromar/status/2135373271063568598',
      evidence_sha256: null,
      status: 'reportado',
      assigned_entity: 'Oromar TV (reporte medio)',
      source_mode: 'online',
      created_at: '2026-12-22T08:53:00-05:00',
      updated_at: '2026-12-22T08:53:00-05:00',
      history: [],
    },
    {
      id: 'inf_seed_v-12',
      folio: 'INF-EC-2026-V12',
      idempotency_key: 'seed_v-12',
      category: 'via_colapsada',
      title: 'Desbordamiento en vía Ayampe – Puerto López',
      description:
        'Río sobre la vía; ECU 911 mantiene paso solo para vehículos livianos en Ayampe / La Rinconada. Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
      urgency: 'alta',
      province: 'Manabí',
      canton: 'Ayampe / Puerto López',
      latitude: -1.678,
      longitude: -80.812,
      address_reference: 'Ayampe – Puerto López',
      source_uri: 'https://x.com/ValleriaMlndz/status/2135373436289429641',
      evidence_url: 'https://x.com/ValleriaMlndz/status/2135373436289429641',
      evidence_sha256: null,
      status: 'reportado',
      assigned_entity: 'ECU 911 Portoviejo',
      source_mode: 'online',
      created_at: '2026-12-22T08:54:00-05:00',
      updated_at: '2026-12-22T08:54:00-05:00',
      history: [],
    },
  ],
};

describe('parseAlerts', () => {
  it('convierte la respuesta real de /api/v1/emergencies y ordena por nivel y fecha', () => {
    const alerts = parseAlerts(REAL_EMERGENCIES_PAYLOAD);
    assert.equal(alerts.length, 5);
    assert.deepEqual(
      alerts.map((a) => a.id),
      ['emg_seed_v-14', 'emg_seed_v-08', 'emg_seed_v-02', 'emg_seed_v-09', 'emg_seed_v-01']
    );

    assert.deepEqual(alerts[0], {
      id: 'emg_seed_v-14',
      title: 'Balance nacional: 23 ríos desbordados y 29 en aumento',
      summary:
        'Hasta el 21-12: 86 fallecidos, 86 heridos, 310.691 impactados, 80.174 viviendas afectadas y 324 destruidas.',
      level: 'roja',
      verified: true,
      provinces: ['Manabí', 'Los Ríos', 'Guayas', 'Esmeraldas', 'Santa Elena', 'El Oro'],
      issuer: 'SNGR / Diario Expreso',
      sourceLabel: 'Diario Expreso',
      sourceUrl: 'https://x.com/Expresoec/status/2135371679320707113',
      updatedAt: '2026-12-22T08:47:00-05:00',
    });
    assert.equal(alerts[1].verified, false);
    assert.equal(alerts[2].verified, true);
    assert.equal(alerts[3].verified, false);
    assert.equal(alerts[4].verified, true);
  });

  it('filtra estados no permitidos, ordena los 5 niveles y compara instantes entre zonas horarias', () => {
    const base = {
      title: 'Alerta',
      summary: 'Detalle',
      provinces: ['Guayas'],
      issuing_org: 'SNGR',
      sources: [],
    };
    const alerts = parseAlerts({
      emergencies: [
        { ...base, id: 'a-pend', alert_level: 'roja', status: 'pendiente_validacion', updated_at: '2026-12-22T10:00:00-05:00' },
        { ...base, id: 'a-cerr', alert_level: 'roja', status: 'cerrada', updated_at: '2026-12-22T10:00:00-05:00' },
        { ...base, id: 'a-rech', alert_level: 'roja', status: 'rechazada', updated_at: '2026-12-22T10:00:00-05:00' },
        { ...base, id: 'a-info', alert_level: 'informativa', status: 'en_monitoreo', updated_at: '2026-12-22T12:00:00-05:00' },
        { ...base, id: 'a-blanca', alert_level: 'blanca', status: 'activa_verificada', updated_at: '2026-12-22T11:00:00-05:00' },
        { ...base, id: 'a-amar', alert_level: 'amarilla', status: 'activa_verificada', updated_at: '2026-12-22T09:00:00-05:00' },
        // 08:30-05:00 = 13:30Z es más reciente que 12:00Z
        { ...base, id: 'a-roja-z', alert_level: 'roja', status: 'activa_verificada', updated_at: '2026-12-22T12:00:00Z' },
        { ...base, id: 'a-roja-ec', alert_level: 'roja', status: 'activa_verificada', updated_at: '2026-12-22T08:30:00-05:00' },
      ],
    });

    assert.deepEqual(
      alerts.map((a) => a.id),
      ['a-roja-ec', 'a-roja-z', 'a-amar', 'a-blanca', 'a-info']
    );
  });

  it('acepta solo URLs https y descarta payloads o registros inválidos sin lanzar excepciones', () => {
    assert.deepEqual(parseAlerts(null), []);
    assert.deepEqual(parseAlerts(undefined), []);
    assert.deepEqual(parseAlerts('texto'), []);
    assert.deepEqual(parseAlerts({ emergencies: 'no-array' }), []);

    const alerts = parseAlerts({
      emergencies: [
        null,
        42,
        { id: 'sin-titulo', alert_level: 'roja', status: 'activa_verificada' },
        {
          id: 'sin-provincias',
          title: 'X',
          summary: 'Y',
          alert_level: 'roja',
          status: 'activa_verificada',
          provinces: [],
          issuing_org: 'SNGR',
          updated_at: '2026-12-22T08:00:00-05:00',
        },
        {
          id: 'fecha-mala',
          title: 'X',
          summary: 'Y',
          alert_level: 'roja',
          status: 'activa_verificada',
          provinces: ['Guayas'],
          issuing_org: 'SNGR',
          updated_at: 'no-es-fecha',
        },
        {
          id: 'url-insegura',
          title: 'Alerta con HTTP',
          summary: 'Resumen',
          alert_level: 'amarilla',
          status: 'activa_verificada',
          provinces: ['Manabí'],
          issuing_org: 'SNGR',
          sources: [
            { label: 'Sitio HTTP', url: 'http://inseguro.example.com/alerta', added_at: '2026-12-22T08:00:00-05:00' },
            { label: 'JS', url: 'javascript:alert(1)', added_at: '2026-12-22T08:00:00-05:00' },
          ],
          updated_at: '2026-12-22T08:00:00-05:00',
        },
        {
          id: 'segunda-fuente-https',
          title: 'Alerta con segunda fuente HTTPS',
          summary: 'Resumen',
          alert_level: 'blanca',
          status: 'en_monitoreo',
          provinces: ['Guayas'],
          issuing_org: 'INAMHI',
          sources: [
            { label: 'HTTP', url: 'http://ejemplo.com', added_at: '2026-12-22T08:00:00-05:00' },
            { label: 'Oficial', url: 'https://www.inamhi.gob.ec/boletin', added_at: '2026-12-22T08:00:00-05:00' },
          ],
          updated_at: '2026-12-22T08:00:00-05:00',
        },
      ],
    });

    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].id, 'url-insegura');
    assert.equal(alerts[0].sourceLabel, 'Sitio HTTP');
    assert.equal(alerts[0].sourceUrl, null);

    assert.equal(alerts[1].id, 'segunda-fuente-https');
    assert.equal(alerts[1].sourceLabel, 'Oficial');
    assert.equal(alerts[1].sourceUrl, 'https://www.inamhi.gob.ec/boletin');
  });
});

describe('parseRoads', () => {
  it('convierte la respuesta real de /api/v1/infrastructure, extrae rutas alternas y ordena por urgencia y fecha', () => {
    const roads = parseRoads(REAL_INFRASTRUCTURE_PAYLOAD);
    assert.equal(roads.length, 7);
    assert.deepEqual(
      roads.map((r) => r.id),
      [
        'inf_seed_v-10',
        'inf_seed_v-03',
        'inf_seed_v-05',
        'inf_seed_v-12',
        'inf_seed_v-06',
        'inf_seed_v-07',
        'inf_seed_v-11',
      ]
    );

    const aloag = roads.find((r) => r.id === 'inf_seed_v-03');
    assert.deepEqual(aloag, {
      id: 'inf_seed_v-03',
      title: 'Vía cerrada: Alóag – Santo Domingo km 83',
      detail: 'Cerrada por deslizamientos de tierra según ECU 911 Portoviejo.',
      alternateRoute: 'Las Mercedes – Los Bancos; Calacalí – La Independencia',
      status: 'en_evaluacion',
      urgency: 'critica',
      province: 'Santo Domingo de los Tsáchilas',
      latitude: -0.415,
      longitude: -78.891,
      approximateLocation: true,
      sourceUrl: 'https://x.com/ECU911PVO/status/2135340700812099884',
      updatedAt: '2026-12-22T06:44:00-05:00',
    });

    const sanVicente = roads.find((r) => r.id === 'inf_seed_v-05');
    assert.equal(
      sanVicente?.detail,
      'Agua acumulada sobre el puente del río Napo. Reporte del 22-12 09:26 indicó nuevo cierre.'
    );
    assert.equal(sanVicente?.alternateRoute, 'E15 Canoa – Jama');
    assert.equal(sanVicente?.approximateLocation, true);

    const guaranda = roads.find((r) => r.id === 'inf_seed_v-07');
    assert.equal(
      guaranda?.detail,
      'Cerrada desde las 07:00 del 22-12 en el tramo San Miguel – Balsapamba por limpieza.'
    );
    assert.equal(guaranda?.alternateRoute, 'Echeandía – Guaranda');

    const puenteGemelo = roads.find((r) => r.id === 'inf_seed_v-10');
    assert.equal(puenteGemelo?.alternateRoute, null);
    assert.equal(puenteGemelo?.approximateLocation, true);
    assert.equal(
      puenteGemelo?.detail,
      'Acumulaciones de 61 y 77 cm de agua; daño de ~100 m hacia La Unión por río Caracol.'
    );
  });

  it('no rompe abreviaturas ni números decimales al extraer ruta alterna', () => {
    const base = {
      category: 'via_colapsada',
      title: 'Cierre vial',
      urgency: 'alta',
      province: 'Manabí',
      latitude: -1.05,
      longitude: -80.45,
      status: 'en_evaluacion',
      assigned_entity: 'MIT',
      source_uri: 'https://x.com/MIT_Ecuador/status/1',
      updated_at: '2026-12-22T09:00:00-05:00',
    };

    const roads = parseRoads({
      reports: [
        {
          ...base,
          id: 'r-abbrev-decimal',
          description:
            'Deslizamiento en km 42.3. Ruta alterna: Av. 15 de Abril km 12.5; Sto. Domingo – Sta. Elena por Pte. Sur. Paso habilitado solo livianos.',
        },
        {
          ...base,
          id: 'r-end-decimal',
          description:
            'Inundación parcial. Ruta alterna: Km. 4.5 vía Calle 2da. y Av. J. Olmedo (U.E. Salinas). Coordenadas referenciales del sector; confirmar punto exacto en sitio.',
        },
        {
          ...base,
          id: 'r-no-approx',
          description: 'Socavón en calzada de 2.5 m. Ruta alterna: Vía N.º 15 km 10.5.',
        },
      ],
    });

    assert.equal(roads.length, 3);

    const r1 = roads.find((r) => r.id === 'r-abbrev-decimal');
    assert.equal(r1?.alternateRoute, 'Av. 15 de Abril km 12.5; Sto. Domingo – Sta. Elena por Pte. Sur');
    assert.equal(r1?.detail, 'Deslizamiento en km 42.3. Paso habilitado solo livianos.');
    assert.equal(r1?.approximateLocation, false);

    const r2 = roads.find((r) => r.id === 'r-end-decimal');
    assert.equal(r2?.alternateRoute, 'Km. 4.5 vía Calle 2da. y Av. J. Olmedo (U.E. Salinas)');
    assert.equal(r2?.detail, 'Inundación parcial.');
    assert.equal(r2?.approximateLocation, true);

    const r3 = roads.find((r) => r.id === 'r-no-approx');
    assert.equal(r3?.alternateRoute, 'Vía N.º 15 km 10.5');
    assert.equal(r3?.detail, 'Socavón en calzada de 2.5 m.');
    assert.equal(r3?.approximateLocation, false);
  });

  it('filtra categorías, excluye atendido y cerrado, valida URLs https y descarta registros incompletos', () => {
    assert.deepEqual(parseRoads(null), []);
    assert.deepEqual(parseRoads({ reports: 'mal' }), []);

    const validBase = {
      title: 'Vía afectada',
      description: 'Cierre por agua.',
      urgency: 'baja',
      province: 'Guayas',
      latitude: -2.19,
      longitude: -79.88,
      assigned_entity: 'ECU 911',
      created_at: '2026-12-22T07:00:00-05:00',
    };

    const roads = parseRoads({
      reports: [
        null,
        { ...validBase, id: 'cat-excluida', category: 'dano_estructural', status: 'reportado' },
        { ...validBase, id: 'cat-rescate', category: 'socorro_rescate', status: 'en_evaluacion' },
        { ...validBase, id: 'est-atendido', category: 'via_colapsada', status: 'atendido' },
        { ...validBase, id: 'est-cerrado', category: 'puente_afectado', status: 'cerrado' },
        { ...validBase, id: 'coord-mala', category: 'via_colapsada', status: 'reportado', latitude: Number.NaN },
        { ...validBase, id: 'coord-rango', category: 'via_colapsada', status: 'reportado', longitude: 200 },
        {
          ...validBase,
          id: 'valida-sin-updated-at',
          category: 'puente_afectado',
          status: 'reportado',
          assigned_entity: null,
          source_uri: 'http://inseguro.example.com',
          evidence_url: 'ftp://inseguro.example.com',
        },
        {
          ...validBase,
          id: 'evidencia-sin-revisar',
          category: 'via_colapsada',
          status: 'en_evaluacion',
          source_uri: null,
          evidence_url: 'https://www.ecu911.gob.ec/reporte/1',
        },
      ],
    });

    assert.equal(roads.length, 2);
    const r1 = roads.find((r) => r.id === 'valida-sin-updated-at');
    assert.equal(r1?.sourceUrl, null);
    assert.equal(r1?.updatedAt, '2026-12-22T07:00:00-05:00');

    const r2 = roads.find((r) => r.id === 'evidencia-sin-revisar');
    assert.equal(r2?.sourceUrl, null, 'la evidencia ciudadana no se presenta como fuente');
  });

  it('solo destaca la ruta alterna si el caso está en evaluación y abre la frase', () => {
    const report = (id: string, status: string, description: string) => ({
      id,
      status,
      description,
      category: 'via_colapsada',
      title: 'Cierre vial',
      urgency: 'alta',
      province: 'Manabí',
      latitude: -1.05,
      longitude: -80.45,
      updated_at: '2026-12-22T09:00:00-05:00',
    });
    const roads = parseRoads({
      reports: [
        report('sin-revisar', 'reportado', 'Vía cortada. Ruta alterna: Jama – Pedernales.'),
        report('negada', 'en_evaluacion', 'No utilizar la ruta alterna: Jama – Pedernales.'),
        report('inicio', 'en_evaluacion', 'Ruta alterna: Jama – Pedernales. Paso lento.'),
      ],
    });
    const byId = new Map(roads.map((road) => [road.id, road]));

    assert.equal(byId.get('sin-revisar')?.alternateRoute, null);
    assert.equal(byId.get('sin-revisar')?.detail, 'Vía cortada. Ruta alterna: Jama – Pedernales.');
    assert.equal(byId.get('sin-revisar')?.status, 'reportado');
    assert.equal(byId.get('negada')?.alternateRoute, null);
    assert.equal(byId.get('negada')?.detail, 'No utilizar la ruta alterna: Jama – Pedernales.');
    assert.equal(byId.get('inicio')?.alternateRoute, 'Jama – Pedernales');
    assert.equal(byId.get('inicio')?.detail, 'Paso lento.');
  });
});

describe('savedCopyDate', () => {
  const now = new Date('2026-12-22T15:00:00Z');

  it('avisa cuando la respuesta es una copia guardada y calla cuando es actual', () => {
    assert.equal(savedCopyDate('Tue, 22 Dec 2026 12:00:00 GMT', now), '2026-12-22T12:00:00.000Z');
    assert.equal(savedCopyDate('Tue, 22 Dec 2026 14:55:00 GMT', now), null);
    assert.equal(savedCopyDate('Tue, 22 Dec 2026 15:20:00 GMT', now), null);
    assert.equal(savedCopyDate(null, now), null);
    assert.equal(savedCopyDate('sin fecha', now), null);
  });
});

describe('filterByProvince', () => {
  it('filtra ítems con province y con provinces, devuelve todos con "" y tolera tildes y mayúsculas', () => {
    const alerts = parseAlerts(REAL_EMERGENCIES_PAYLOAD);
    const roads = parseRoads(REAL_INFRASTRUCTURE_PAYLOAD);

    assert.equal(filterByProvince(alerts, '').length, 5);
    assert.equal(filterByProvince(alerts, '   ').length, 5);
    assert.equal(filterByProvince(alerts, 'Manabí').length, 4);
    assert.equal(filterByProvince(alerts, 'manabi').length, 4);
    assert.equal(filterByProvince(alerts, 'Azuay').length, 0);

    assert.equal(filterByProvince(roads, '').length, 7);
    assert.equal(filterByProvince(roads, 'Manabí').length, 3);
    assert.equal(filterByProvince(roads, 'los rios').length, 1);
    assert.equal(filterByProvince(roads, 'Santo Domingo de los Tsachilas').length, 1);
  });
});

describe('latestUpdate', () => {
  it('compara instantes reales sin depender del orden lexicográfico y maneja listas vacías o inválidas', () => {
    assert.equal(latestUpdate([]), null);
    assert.equal(latestUpdate([{ updatedAt: 'invalida' }]), null);

    // 2026-12-22T08:47:00-05:00 (= 13:47Z) es posterior a 2026-12-22T12:00:00Z aunque lexicográficamente "12" > "08"
    const latest = latestUpdate([
      { updatedAt: '2026-12-22T12:00:00Z' },
      { updatedAt: '2026-12-22T08:47:00-05:00' },
      { updatedAt: 'no-fecha' },
    ]);
    assert.equal(latest, '2026-12-22T08:47:00-05:00');

    const alerts = parseAlerts(REAL_EMERGENCIES_PAYLOAD);
    const roads = parseRoads(REAL_INFRASTRUCTURE_PAYLOAD);
    assert.equal(latestUpdate([...alerts, ...roads]), '2026-12-22T08:54:00-05:00');
  });
});

describe('formatUpdatedAt', () => {
  it('formatea relativo bajo 12 h, absoluto desde 12 h o futuro en America/Guayaquil y sin punto en el mes', () => {
    const fixedNow = new Date('2026-12-22T12:00:00-05:00');

    assert.equal(formatUpdatedAt('2026-12-22T11:59:30-05:00', fixedNow), 'hace menos de 1 min');
    assert.equal(formatUpdatedAt('2026-12-22T11:55:00-05:00', fixedNow), 'hace 5 min');
    assert.equal(formatUpdatedAt('2026-12-22T11:01:00-05:00', fixedNow), 'hace 59 min');
    assert.equal(formatUpdatedAt('2026-12-22T11:00:00-05:00', fixedNow), 'hace 1 h');
    assert.equal(formatUpdatedAt('2026-12-22T08:47:00-05:00', fixedNow), 'hace 3 h');
    assert.equal(formatUpdatedAt('2026-12-22T00:01:00-05:00', fixedNow), 'hace 11 h');

    // Exactamente 12 h: pasa a fecha absoluta sin punto en el mes
    assert.equal(formatUpdatedAt('2026-12-22T00:00:00-05:00', fixedNow), '22 dic, 00:00');
    // Conversión UTC -> America/Guayaquil (13:47Z = 08:47-05:00)
    assert.equal(
      formatUpdatedAt('2026-12-22T13:47:00Z', new Date('2026-12-23T08:00:00-05:00')),
      '22 dic, 08:47'
    );
    // Fecha futura -> fecha absoluta
    assert.equal(formatUpdatedAt('2026-12-22T12:05:00-05:00', fixedNow), '22 dic, 12:05');
    // Sin punto en ningún mes
    assert.equal(
      formatUpdatedAt('2026-12-21T21:26:00-05:00', new Date('2026-12-22T15:00:00-05:00')),
      '21 dic, 21:26'
    );
    assert.equal(
      formatUpdatedAt('2026-01-05T09:15:00-05:00', fixedNow).includes('.'),
      false
    );

    // Fechas inválidas
    assert.equal(formatUpdatedAt('', fixedNow), 'sin fecha');
    assert.equal(formatUpdatedAt('fecha-invalida', fixedNow), 'sin fecha');
  });
});

describe('staleNotice', () => {
  const now = new Date('2026-12-22T15:00:00-05:00');

  it('no avisa mientras el dato tiene 6 h o menos', () => {
    assert.equal(staleNotice('2026-12-22T14:30:00-05:00', now), null);
    assert.equal(staleNotice('2026-12-22T09:00:00-05:00', now), null);
  });

  it('pasadas 6 h dice desde qué hora está sin confirmar, en hora de Ecuador', () => {
    assert.equal(staleNotice('2026-12-22T08:54:00-05:00', now), 'Sin confirmar desde las 08:54');
    assert.equal(staleNotice('2026-12-22T13:54:00Z', now), 'Sin confirmar desde las 08:54');
    assert.equal(staleNotice('2026-12-22T01:10:00-05:00', now), 'Sin confirmar desde la 01:10');
  });

  it('si es de otro día incluye la fecha, aunque hayan pasado pocas horas', () => {
    assert.equal(staleNotice('2026-12-21T22:01:00-05:00', now), 'Sin confirmar desde el 21 dic, 22:01');
    assert.equal(
      staleNotice('2026-12-21T22:01:00-05:00', new Date('2026-12-22T05:00:00-05:00')),
      'Sin confirmar desde el 21 dic, 22:01'
    );
  });

  it('una fecha ilegible cuenta como sin confirmar y un reloj adelantado no dispara el aviso', () => {
    assert.equal(staleNotice('fecha-invalida', now), 'Sin confirmar: no tiene fecha');
    assert.equal(staleNotice('2026-12-22T15:05:00-05:00', now), null);
  });

  it('usa el mismo plazo que la bandeja de reportes para vías y alertas', () => {
    const items = listIntakeItems({}).items.filter((item) => item.category === 'via' || item.category === 'alerta');
    assert.ok(items.length > 0);
    for (const item of items) assert.equal(item.ttl_hours, STALE_AFTER_HOURS);
  });
});

describe('roadStaleNotice', () => {
  const now = new Date('2026-12-22T15:00:00-05:00');
  const road = { category: 'via_colapsada', status: 'en_evaluacion', created_at: '2026-12-22T06:44:00-05:00' };

  it('avisa en vías y puentes que siguen activos', () => {
    assert.equal(roadStaleNotice(road, now), 'Sin confirmar desde las 06:44');
    assert.equal(roadStaleNotice({ ...road, category: 'puente_afectado', status: 'reportado' }, now), 'Sin confirmar desde las 06:44');
  });

  it('cuenta desde la última confirmación, no desde que se creó', () => {
    assert.equal(roadStaleNotice({ ...road, updated_at: '2026-12-22T14:00:00-05:00' }, now), null);
  });

  it('no aplica a vías ya atendidas ni a reportes que no son de vías', () => {
    assert.equal(roadStaleNotice({ ...road, status: 'atendido' }, now), null);
    assert.equal(roadStaleNotice({ ...road, status: 'cerrado' }, now), null);
    assert.equal(roadStaleNotice({ ...road, category: 'maquinaria_pesada' }, now), null);
  });
});

describe('directionsUrl', () => {
  it('genera el enlace de Google Maps con latitud y longitud', () => {
    assert.equal(
      directionsUrl(-0.415, -78.891),
      'https://www.google.com/maps/dir/?api=1&destination=-0.415,-78.891'
    );
    assert.equal(
      directionsUrl(0.9854, -79.6582),
      'https://www.google.com/maps/dir/?api=1&destination=0.9854,-79.6582'
    );
  });
});

describe('isOpenNow', () => {
  it('evalúa los horarios reales de MTDH y devuelve null para Asamblea Nacional', () => {
    const mtdhHours = OFFICIAL_MTDH_CENTERS[0].operating_hours; // "Lunes a Domingo 08h00 a 18h00"
    const asambleaHours = OFFICIAL_ASAMBLEA_CENTERS[0].operating_hours; // "Consultar horario provincial (...)"

    // Martes 22 dic 2026 en America/Guayaquil
    assert.equal(isOpenNow(mtdhHours, new Date('2026-12-22T07:59:00-05:00')), false);
    assert.equal(isOpenNow(mtdhHours, new Date('2026-12-22T08:00:00-05:00')), true);
    assert.equal(isOpenNow(mtdhHours, new Date('2026-12-22T17:59:00-05:00')), true);
    assert.equal(isOpenNow(mtdhHours, new Date('2026-12-22T18:00:00-05:00')), false);
    // Domingo 27 dic 2026
    assert.equal(isOpenNow(mtdhHours, new Date('2026-12-27T12:00:00-05:00')), true);

    assert.equal(isOpenNow(asambleaHours, new Date('2026-12-22T12:00:00-05:00')), null);
  });

  it('entiende Lunes a Viernes, variantes con 08:00, abreviaturas y cruces de medianoche UTC', () => {
    const lv = 'Lunes a Viernes 08h00 a 17h00';
    // Viernes 25 dic 2026
    assert.equal(isOpenNow(lv, new Date('2026-12-25T08:00:00-05:00')), true);
    assert.equal(isOpenNow(lv, new Date('2026-12-25T16:59:00-05:00')), true);
    assert.equal(isOpenNow(lv, new Date('2026-12-25T17:00:00-05:00')), false);
    // Sábado 26 dic 2026 10:00 Guayaquil
    assert.equal(isOpenNow(lv, new Date('2026-12-26T10:00:00-05:00')), false);
    // Viernes 25 dic 2026 21:00 Guayaquil = Sábado 26 dic 02:00 UTC (fuera de horario)
    assert.equal(isOpenNow(lv, new Date('2026-12-26T02:00:00Z')), false);
    // Viernes 25 dic 2026 16:30 Guayaquil = 21:30 UTC (abierto)
    assert.equal(isOpenNow(lv, new Date('2026-12-25T21:30:00Z')), true);

    // Variantes con dos puntos y guiones
    assert.equal(
      isOpenNow('Lunes a Viernes 08:00 a 17:00', new Date('2026-12-22T10:30:00-05:00')),
      true
    );
    assert.equal(
      isOpenNow('Lun–Dom 08:00–18:00', new Date('2026-12-27T08:00:00-05:00')),
      true
    );
    assert.equal(
      isOpenNow('L-D 08h00 a 18h00', new Date('2026-12-27T17:59:00-05:00')),
      true
    );
    assert.equal(
      isOpenNow('Todos los días 08:00–18:00', new Date('2026-12-27T19:00:00-05:00')),
      false
    );
    assert.equal(
      isOpenNow('Mar–Vie 07:00–19:00 · Sáb 07:00–18:00', new Date('2026-12-26T17:30:00-05:00')),
      true
    );
    assert.equal(
      isOpenNow('Mar–Vie 07:00–19:00 · Sáb 07:00–18:00', new Date('2026-12-28T10:00:00-05:00')),
      false
    );
    assert.equal(
      isOpenNow('Sábado 08h00 a 13h00', new Date('2026-12-26T10:00:00-05:00')),
      true
    );
    assert.equal(
      isOpenNow('Lunes a Viernes, de 08:00 a 17:00', new Date('2026-12-22T10:00:00-05:00')),
      true
    );
  });

  it('devuelve null ante cualquier horario ambiguo o desconocido', () => {
    const now = new Date('2026-12-22T10:00:00-05:00');
    assert.equal(isOpenNow('', now), null);
    assert.equal(isOpenNow('Hasta 25-12 16:00', now), null);
    assert.equal(isOpenNow('08:00 a 18:00', now), null);
    assert.equal(isOpenNow('M-V 08:00 a 17:00', now), null);
    assert.equal(isOpenNow('Lunes a Domingo 18h00 a 08h00', now), null);
    assert.equal(isOpenNow('Lunes a Domingo 08h00 a 18h00 (cerrado al mediodía)', now), null);
    assert.equal(isOpenNow('Lunes a Domingo 25h00 a 26h00', now), null);
    assert.equal(isOpenNow('Lunes a Domingo 08h00 a 18h00', new Date('invalid')), null);
  });
});
