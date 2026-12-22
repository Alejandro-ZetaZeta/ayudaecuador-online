/**
 * Curated El Niño 2026 field dataset imported from:
 * /public/assets/aistudio/ayudaecuador-el-nino-2026.lnd_8fa21831.txt
 * Cut-off: 2026-12-22 09:30 UTC-5 (Ecuador).
 *
 * Privacy policy:
 * - Operational phone/WhatsApp contacts explicitly published by centers ARE kept.
 * - Personal bank account numbers from flyers are NEVER transcribed.
 * - Protected Phase 2 missing-person items carry NO names, photos, or family contacts.
 */

export type TimelineCategory =
  | 'acopio'
  | 'albergue'
  | 'necesidad'
  | 'organizacion'
  | 'alerta'
  | 'via'
  | 'protegido_fase_2'
  | 'actividad_voluntaria';

export interface CuratedTimelineRecord {
  id: string;
  category: TimelineCategory;
  title: string;
  summary: string;
  province: string;
  city: string;
  address_or_ref: string | null;
  public_contact: string | null;
  operating_hours: string | null;
  items_or_capacity: string | null;
  confidence: 'alta' | 'media' | 'baja';
  verification_status: 'verificado_oficial' | 'reportado_medio' | 'por_confirmar';
  needs_verification: boolean;
  verification_note: string | null;
  alternate_route: string | null;
  source_name: string;
  source_uri: string;
  published_at: string; // ISO-8601 with -05:00
  is_public: boolean;
}

export const EL_NINO_2026_CUTOFF = '2026-12-22T09:30:00-05:00';

export const EL_NINO_2026_SUMMARY = {
  total_records: 53,
  acopios_y_albergues: 19,
  necesidades: 11,
  organizaciones: 6,
  alertas_y_vias: 14,
  casos_protegidos_fase_2: 3,
  por_confirmar: 23,
  provincias: 13,
  corte_utc5: '2026-12-22 09:30 UTC-5',
};

export const EL_NINO_2026_RECORDS: CuratedTimelineRecord[] = [
  // ── 19 Acopios y Albergues ───────────────────────────────────────────────
  {
    id: 'a-01', category: 'acopio', title: 'Orkiola Estudio',
    summary: 'Centro de acopio ciudadano. Recibe ropa, higiene personal, alimentos no perecibles, herramientas de limpieza y botas (prioridad).',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Av. Universitaria 2, calles U8 y U9, detrás de Latitud Cero',
    public_contact: null, operating_hours: null, items_or_capacity: 'Ropa, higiene, alimentos no perecibles, limpieza, botas',
    confidence: 'media', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Ciudad Manta proviene del texto del post; confirmar horario y que no se confunda con Portoviejo Norte.',
    alternate_route: null, source_name: '@rodrigopachecoE', source_uri: 'https://x.com/rodrigopachecoE/status/2135380088573026412',
    published_at: '2026-12-22T09:21:00-05:00', is_public: true,
  },
  {
    id: 'a-02', category: 'acopio', title: 'La Voz del Socio (BSC)',
    summary: 'Centro de acopio que solicita cobijas, sábanas, agua y alimentos no perecibles para afectados de Manabí. Cuenta bancaria omitida por política antifraude.',
    province: 'Por confirmar', city: 'No indicada', address_or_ref: 'Eloy Alfaro y Brasil',
    public_contact: 'WhatsApp 0983958016', operating_hours: null, items_or_capacity: 'Cobijas, sábanas, agua, alimentos no perecibles',
    confidence: 'baja', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Falta confirmar la ciudad y verificar canal oficial antes de difundir cuentas.',
    alternate_route: null, source_name: '@Sitio_Amarillo', source_uri: 'https://x.com/Sitio_Amarillo/status/2135338549738185037',
    published_at: '2026-12-22T06:35:00-05:00', is_public: true,
  },
  {
    id: 'a-03', category: 'acopio', title: 'Acopio ciudadano sector sur (Acacias)',
    summary: 'Punto vecinal en el sur de Guayaquil para recolección de alimentos no perecibles con destino a familias damnificadas de Manabí.',
    province: 'Guayas', city: 'Guayaquil', address_or_ref: 'Acacias MZ-C2, Villa 4',
    public_contact: '0999071870 / 0982547248', operating_hours: null, items_or_capacity: 'Alimentos no perecibles',
    confidence: 'baja', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Iniciativa ciudadana sin entidad responsable identificada.',
    alternate_route: null, source_name: '@CarpioGc', source_uri: 'https://x.com/CarpioGc/status/2135293213170933927',
    published_at: '2026-12-22T03:35:00-05:00', is_public: true,
  },
  {
    id: 'a-04', category: 'acopio', title: 'Parque Urbano Cumandá (Quito Solidario)',
    summary: 'Punto municipal habilitado dentro de la campaña Quito Solidario, Dona con Corazón.',
    province: 'Pichincha', city: 'Quito', address_or_ref: 'Av. 24 de Mayo, ex terminal terrestre',
    public_contact: 'Canal municipal / QR del flyer oficial', operating_hours: 'Mar–Vie 07:00–19:00 · Sáb 07:00–18:00',
    items_or_capacity: 'Sal, arroz, atún, pasta, sardinas, avena, aceite, harina, panela, granos, agua embotellada',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'Parque Urbano Cumandá', source_uri: 'https://x.com/quitocumanda/status/2135365182675173703',
    published_at: '2026-12-22T08:21:00-05:00', is_public: true,
  },
  {
    id: 'a-05', category: 'acopio', title: 'Cámara de Comercio de Quito',
    summary: 'Recepción de artículos nuevos para hogares damnificados en Edificio Las Cámaras.',
    province: 'Pichincha', city: 'Quito', address_or_ref: 'Edificio Las Cámaras, Amazonas y República',
    public_contact: 'Correo institucional en el comunicado oficial', operating_hours: 'Lun–Vie 08:30–16:30',
    items_or_capacity: 'Solo artículos nuevos: limpieza, aseo, termos, vajilla, utensilios, cocinetas',
    confidence: 'media', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Difundido por terceros; confirmar vigencia en canal oficial de la Cámara.',
    alternate_route: null, source_name: '@WashingtonAPP19', source_uri: 'https://x.com/WashingtonAPP19/status/2135335167644336560',
    published_at: '2026-12-22T06:22:00-05:00', is_public: true,
  },
  {
    id: 'a-06', category: 'acopio', title: 'Estaciones de transporte municipal de Quito',
    summary: 'Recepción permanente en estaciones Río Coca, Quitumbe, Guamaní, El Labrador, El Recreo y oficinas La Magdalena.',
    province: 'Pichincha', city: 'Quito', address_or_ref: 'Río Coca, Quitumbe, Guamaní, El Labrador, El Recreo y La Magdalena',
    public_contact: 'Pasajeros Quito (canal municipal)', operating_hours: null,
    items_or_capacity: 'Alimentos no perecibles, higiene personal, pañales',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'Pasajeros Quito', source_uri: 'https://x.com/PasajerosQuito/status/2135062849244536934',
    published_at: '2026-12-21T12:20:00-05:00', is_public: true,
  },
  {
    id: 'a-07', category: 'acopio', title: 'Edificio Gobierno Zonal',
    summary: 'Centro de acopio habilitado en Guayas para familias afectadas de Manabí.',
    province: 'Guayas', city: 'Guayaquil', address_or_ref: 'Av. Francisco de Orellana y Justino Cornejo',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: true,
    verification_note: 'Falta confirmar horario de atención y vigencia.',
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-08', category: 'acopio', title: 'Illingworth 112',
    summary: 'Punto de acopio listado entre los centros habilitados en Guayas.',
    province: 'Guayas', city: 'Guayaquil', address_or_ref: 'Illingworth 112, entre Pichincha y Malecón',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-09', category: 'acopio', title: 'Acopio Durán',
    summary: 'Punto de acopio habilitado en el cantón Durán dentro de la lista provincial de Guayas.',
    province: 'Guayas', city: 'Durán', address_or_ref: 'Av. Amazonas y calle Chone',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-10', category: 'acopio', title: 'Fundación Amazonas del Ecuador (Nobol)',
    summary: 'Centro de acopio en Nobol reportado dentro de los puntos habilitados de Guayas.',
    province: 'Guayas', city: 'Nobol', address_or_ref: 'Av. Río Amazonas y Roberto Núñez',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-11', category: 'acopio', title: 'Acopio Milagro',
    summary: 'Centro de acopio en el cantón Milagro dentro del listado de Guayas.',
    province: 'Guayas', city: 'Milagro', address_or_ref: 'Av. 17 de Septiembre y Av. Cristóbal Colón',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-12', category: 'acopio', title: 'Acopio El Empalme',
    summary: 'Centro de acopio en El Empalme frente a Mi Comisariato.',
    province: 'Guayas', city: 'El Empalme', address_or_ref: 'Vía Manabí, cdla. San Miguel, frente a Mi Comisariato',
    public_contact: null, operating_hours: null, items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'WQ Radio', source_uri: 'https://x.com/wq_radio/status/2135140329364062652',
    published_at: '2026-12-21T17:28:00-05:00', is_public: true,
  },
  {
    id: 'a-13', category: 'acopio', title: 'Gobernación de Tungurahua',
    summary: 'Punto oficial provincial de acopio en Ambato.',
    province: 'Tungurahua', city: 'Ambato', address_or_ref: 'Pareja Diezcanseco, entre Noboa y Camaño',
    public_contact: null, operating_hours: 'Lun–Dom 08:00–18:00', items_or_capacity: null,
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'La Veci', source_uri: 'https://x.com/lavecicom/status/2135242350246887637',
    published_at: '2026-12-22T00:13:00-05:00', is_public: true,
  },
  {
    id: 'a-14', category: 'acopio', title: 'Puntos de la Gobernación del Azuay',
    summary: 'Tres sedes coordinadas en Cuenca: Remigio Crespo y Los Ríos; Calle Larga y Presidente Borrero; ex CREA.',
    province: 'Azuay', city: 'Cuenca', address_or_ref: 'Remigio Crespo y Los Ríos; Calle Larga y Borrero; ex CREA',
    public_contact: null, operating_hours: 'Todos los días 08:00–18:00',
    items_or_capacity: 'Agua, alimentos, limpieza, mosquiteros, botas de caucho, bombas de succión',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'El Dato', source_uri: 'https://x.com/ElDatoNews/status/2135056313784672594',
    published_at: '2026-12-21T11:54:00-05:00', is_public: true,
  },
  {
    id: 'a-15', category: 'acopio', title: 'FITSPOT San Vicente',
    summary: 'Punto de acopio ciudadano de la red «Nos cuidamos entre nosotrxs».',
    province: 'Manabí', city: 'San Vicente', address_or_ref: '4 de Diciembre y Juan Fourlani',
    public_contact: '0969062471', operating_hours: null, items_or_capacity: null,
    confidence: 'baja', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Publicado el 21-12; confirmar si sigue abierto tras el temporal del 22-12.',
    alternate_route: null, source_name: '@AMANDLAMedio', source_uri: 'https://x.com/AMANDLAMedio/status/2135071480031453373',
    published_at: '2026-12-21T12:54:00-05:00', is_public: true,
  },
  {
    id: 'a-16', category: 'acopio', title: 'Acopio Costa Azul (Manta)',
    summary: 'Punto de acopio ciudadano en Costa Azul, Manta.',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Costa Azul, Las Marías 1, Mz. 1, Lote 1',
    public_contact: '0983994012', operating_hours: null, items_or_capacity: null,
    confidence: 'baja', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Confirmar vigencia tras alerta de desbordamiento del río Burro.',
    alternate_route: null, source_name: '@AMANDLAMedio', source_uri: 'https://x.com/AMANDLAMedio/status/2135071480031453373',
    published_at: '2026-12-21T12:54:00-05:00', is_public: true,
  },
  {
    id: 'a-17', category: 'acopio', title: 'Acopio Portoviejo (15 de Abril)',
    summary: 'Punto ciudadano en Portoviejo detrás de Farmacia Magistral.',
    province: 'Manabí', city: 'Portoviejo', address_or_ref: '15 de Abril, detrás de la Farmacia Magistral',
    public_contact: '0980840914', operating_hours: null, items_or_capacity: null,
    confidence: 'baja', verification_status: 'por_confirmar', needs_verification: true,
    verification_note: 'Confirmar vigencia y horario actual.',
    alternate_route: null, source_name: '@AMANDLAMedio', source_uri: 'https://x.com/AMANDLAMedio/status/2135071480031453373',
    published_at: '2026-12-21T12:54:00-05:00', is_public: true,
  },
  {
    id: 'a-18', category: 'albergue', title: 'Refugio Mercado Municipal (San Vicente)',
    summary: '92 familias (429 personas) permanecen alojadas tras el nuevo temporal de la noche del 21 y madrugada del 22 de diciembre.',
    province: 'Manabí', city: 'San Vicente', address_or_ref: 'Mercado Municipal de San Vicente',
    public_contact: null, operating_hours: null, items_or_capacity: '92 familias (429 personas)',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'Visionarias', source_uri: 'https://x.com/visionariasec/status/2135381473460896146',
    published_at: '2026-12-22T09:26:00-05:00', is_public: true,
  },
  {
    id: 'a-19', category: 'albergue', title: 'Albergues activos de Manta',
    summary: 'Exgeriátrico y Casa de la Mujer activos; 817 fichas EVIN en Nuevo Tarqui y próximo albergue en Réplica Manta para 100 familias.',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Exgeriátrico, Casa de la Mujer y próximo en Réplica Manta',
    public_contact: null, operating_hours: null, items_or_capacity: '817 fichas EVIN; +100 familias próximas',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: true,
    verification_note: 'Faltan direcciones exactas de los albergues.',
    alternate_route: null, source_name: 'Conectados593', source_uri: 'https://x.com/Conectados593/status/2135377128925298961',
    published_at: '2026-12-22T09:09:00-05:00', is_public: true,
  },

  // ── 11 Necesidades ───────────────────────────────────────────────────────
  {
    id: 'n-01', category: 'necesidad', title: 'Botas y artículos de higiene en Manta',
    summary: 'Prioridad reportada por el punto de acopio Orkiola Estudio.',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Orkiola Estudio', public_contact: null, operating_hours: null,
    items_or_capacity: 'Botas de caucho, higiene personal', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: '@rodrigopachecoE', source_uri: 'https://x.com/rodrigopachecoE/status/2135380088573026412',
    published_at: '2026-12-22T09:21:00-05:00', is_public: true,
  },
  {
    id: 'n-02', category: 'necesidad', title: 'Voluntarios con app móvil para censo en Manta',
    summary: 'La Alcaldía de Manta solicita voluntarios que manejen aplicación móvil para censar hogares afectados (capacitación en Patronato Municipal / mantacapacita.com).',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Patronato Municipal de Manta',
    public_contact: 'https://mantacapacita.com', operating_hours: null,
    items_or_capacity: 'Voluntariado digital / censo de campo', confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Alcaldía de Manta', source_uri: 'https://x.com/manta_alcaldia/status/2135345058287386762',
    published_at: '2026-12-22T07:01:00-05:00', is_public: true,
  },
  {
    id: 'n-03', category: 'necesidad', title: 'Reporte ciudadano: Canoa bajo el agua (01:37)',
    summary: 'Llamado ciudadano de auxilio etiquetado como SOS Canoa mencionando organismos de emergencia.',
    province: 'Manabí', city: 'Canoa', address_or_ref: 'Canoa', public_contact: null, operating_hours: null,
    items_or_capacity: 'Confirmar alcance con ECU 911 o GAD', confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Sin detalle de necesidades ni número de afectados; confirmar con ECU 911.',
    alternate_route: null, source_name: '@boscoalejandro', source_uri: 'https://x.com/boscoalejandro/status/2135263610758717944',
    published_at: '2026-12-22T01:38:00-05:00', is_public: true,
  },
  {
    id: 'n-04', category: 'necesidad', title: 'Maquinaria, comida y medicinas en San Vicente',
    summary: 'Reporte señala necesidad urgente de maquinaria, alimentos y medicinas en San Vicente.',
    province: 'Manabí', city: 'San Vicente', address_or_ref: 'San Vicente', public_contact: null, operating_hours: null,
    items_or_capacity: 'Maquinaria pesada, alimentos, medicinas', confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Requiere validación oficial del COE.',
    alternate_route: null, source_name: '@MoniVelasquezV', source_uri: 'https://x.com/MoniVelasquezV/status/2135210585482576110',
    published_at: '2026-12-21T22:07:00-05:00', is_public: true,
  },
  {
    id: 'n-05', category: 'necesidad', title: 'Control de mosquitos en albergues de Manabí',
    summary: 'Entrevista reporta problemas sanitarios por proliferación de mosquitos (repelentes, mosquiteros, toldos).',
    province: 'Manabí', city: 'Albergues', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Repelentes, mosquiteros, toldos', confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Sin pedido formal ni cantidades especificadas.',
    alternate_route: null, source_name: 'MQ Radio', source_uri: 'https://x.com/MQRadiofm/status/2135366449950495069',
    published_at: '2026-12-22T08:26:00-05:00', is_public: true,
  },
  {
    id: 'n-06', category: 'necesidad', title: 'Alimento y refugio para animales en Manabí',
    summary: 'Medio local reporta refugios de animales al límite tras las lluvias de El Niño.',
    province: 'Manabí', city: 'Provincial', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Alimento para mascotas y apoyo veterinario', confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Falta confirmar cifras y refugios concretos.',
    alternate_route: null, source_name: 'Manabí Noticias', source_uri: 'https://x.com/manabi_noticias/status/2135356749850738829',
    published_at: '2026-12-22T07:48:00-05:00', is_public: true,
  },
  {
    id: 'n-07', category: 'necesidad', title: 'Cobijas, sábanas, agua y alimentos para Manabí',
    summary: 'Pedido vinculado al acopio La Voz del Socio (a-02).',
    province: 'Manabí', city: 'Destino provincial', address_or_ref: null, public_contact: 'WhatsApp 0983958016', operating_hours: null,
    items_or_capacity: 'Cobijas, sábanas, agua, alimentos', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: '@Sitio_Amarillo', source_uri: 'https://x.com/Sitio_Amarillo/status/2135338549738185037',
    published_at: '2026-12-22T06:35:00-05:00', is_public: true,
  },
  {
    id: 'n-08', category: 'necesidad', title: 'Inundación del terminal y techos dañados en Babahoyo',
    summary: 'Los Ríos acumula 71.710 personas impactadas y 11.481 viviendas afectadas según Gestión de Riesgos.',
    province: 'Los Ríos', city: 'Babahoyo', address_or_ref: 'Terminal Terrestre de Babahoyo', public_contact: null, operating_hours: null,
    items_or_capacity: 'Atención de emergencia e insumos', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Tiempo Real', source_uri: 'https://x.com/TiempoRealEC/status/2135364872594448601',
    published_at: '2026-12-22T08:20:00-05:00', is_public: true,
  },
  {
    id: 'n-09', category: 'necesidad', title: 'Deslizamiento en Playa Grande, Quevedo',
    summary: 'Deslizamiento dejó un fallecido y dos heridos; equipos de respuesta acudieron al sitio.',
    province: 'Los Ríos', city: 'Quevedo', address_or_ref: 'Sector Playa Grande', public_contact: null, operating_hours: null,
    items_or_capacity: 'Respuesta y estabilización', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'MinMedio', source_uri: 'https://x.com/MinMedio/status/2135378739940770064',
    published_at: '2026-12-22T09:15:00-05:00', is_public: true,
  },
  {
    id: 'n-10', category: 'necesidad', title: 'Evacuación y conectividad en Esmeraldas y Santo Domingo',
    summary: 'SNGR reporta eventos en Club Unión, Propicia 2, río Mache (Quinindé), río Ompe (La Concordia) y San Jacinto del Búa.',
    province: 'Esmeraldas', city: 'Esmeraldas / Sto. Domingo', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Evacuación, evaluación de daños, conectividad', confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Secretaría Nacional de Gestión de Riesgos', source_uri: 'https://x.com/carolozanohok/status/2135349941581021656',
    published_at: '2026-12-22T07:21:00-05:00', is_public: true,
  },
  {
    id: 'n-11', category: 'necesidad', title: 'Familias albergadas en Santa Elena',
    summary: 'Ministerio de Gobierno reporta atención alimentaria y psicológica a familias tras ingreso de agua a viviendas.',
    province: 'Santa Elena', city: 'Por precisar', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Alimentación, acompañamiento psicosocial', confidence: 'media', verification_status: 'verificado_oficial',
    needs_verification: true, verification_note: 'Falta nombre y dirección del albergue.',
    alternate_route: null, source_name: 'Ministerio de Gobierno', source_uri: 'https://x.com/MinGobiernoEc/status/2135170993169572081',
    published_at: '2026-12-21T19:30:00-05:00', is_public: true,
  },

  // ── 6 Organizaciones activas ─────────────────────────────────────────────
  {
    id: 'o-01', category: 'organizacion', title: 'Municipio de Quito: 3.700 kits enviados a Manabí',
    summary: 'Contingente hacia San Vicente y Manta con alimentos, vituallas, colchones, tanqueros y brigadas médicas y veterinarias.',
    province: 'Manabí', city: 'San Vicente / Manta', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: '3.700 kits + brigadas', confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Klave', source_uri: 'https://x.com/klaveec/status/2135337726408851912',
    published_at: '2026-12-22T06:30:00-05:00', is_public: true,
  },
  {
    id: 'o-02', category: 'organizacion', title: 'MTDH y volquetas de limpieza en Manta',
    summary: 'MTDH continúa el registro de familias afectadas y llegan volquetas adicionales para limpieza.',
    province: 'Manabí', city: 'Manta', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Registro social y limpieza', confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Secretaría de Comunicación', source_uri: 'https://x.com/ComunicacionEc/status/2135363350208880838',
    published_at: '2026-12-22T08:12:00-05:00', is_public: true,
  },
  {
    id: 'o-03', category: 'organizacion', title: 'Fundación Río Manta',
    summary: 'Convocatoria a donaciones y voluntariado local para familias afectadas por inundaciones.',
    province: 'Manabí', city: 'Manta', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Donaciones y voluntariado', confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Sin dirección ni contacto publicado.',
    alternate_route: null, source_name: '@yaerueuphemia', source_uri: 'https://x.com/yaerueuphemia/status/2135199061137334676',
    published_at: '2026-12-21T21:19:00-05:00', is_public: true,
  },
  {
    id: 'o-04', category: 'organizacion', title: 'Prefectura de El Oro — campaña «Ayúdanos a ayudar»',
    summary: 'Recolección provincial de víveres; 4 centros reportados en Machala (direcciones pendientes).',
    province: 'El Oro', city: 'Machala', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Agua y alimentos no perecibles', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: true, verification_note: 'Faltan direcciones exactas de los 4 centros de Machala.',
    alternate_route: null, source_name: 'Machala Móvil', source_uri: 'https://x.com/machalamovil/status/2135352158736482739',
    published_at: '2026-12-22T07:31:00-05:00', is_public: true,
  },
  {
    id: 'o-05', category: 'organizacion', title: 'COE Cantonal de Manta en sesión permanente',
    summary: 'Mesas técnicas activas para identificar necesidades, ayuda disponible y despliegue de contingentes.',
    province: 'Manabí', city: 'Manta', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Coordinación interinstitucional', confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Alcaldía de Manta', source_uri: 'https://x.com/manta_alcaldia/status/2135190159368794112',
    published_at: '2026-12-21T20:43:00-05:00', is_public: true,
  },
  {
    id: 'o-06', category: 'organizacion', title: 'Bomberos Quito — contingente en San Vicente',
    summary: 'Segundo equipo especializado con drones, canes de rescate y recorridos fluviales.',
    province: 'Manabí', city: 'San Vicente', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: 'Drones, canes, rescate fluvial', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Llamingo', source_uri: 'https://x.com/LlamingoE/status/2135148311560479167',
    published_at: '2026-12-21T17:58:00-05:00', is_public: true,
  },

  // ── 14 Alertas oficiales y estado de vías ────────────────────────────────
  {
    id: 'v-01', category: 'alerta', title: 'Advertencia INAMHI N.º 94 por lluvias',
    summary: 'Lluvias moderadas a fuertes en Esmeraldas, Manabí, Santa Elena, El Carmen y Flavio Alfaro. Vigente hasta el viernes 25-12 a las 16:00.',
    province: 'Nacional', city: 'Costa y zonas bajas', address_or_ref: null, public_contact: null, operating_hours: 'Hasta 25-12 16:00',
    items_or_capacity: null, confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'INAMHI', source_uri: 'https://x.com/inamhi_ec/status/2135305239750176936',
    published_at: '2026-12-22T04:23:00-05:00', is_public: true,
  },
  {
    id: 'v-02', category: 'alerta', title: 'COE Nacional: lluvias intensas + pleamar',
    summary: 'Alerta de mayor riesgo en Guayas, El Oro, Los Ríos, Manabí y Esmeraldas.',
    province: 'Nacional', city: 'Perfil costero', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: null, confidence: 'alta', verification_status: 'verificado_oficial',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'COE Nacional', source_uri: 'https://x.com/CoeNacional_Ec/status/2135200382691287106',
    published_at: '2026-12-21T21:26:00-05:00', is_public: true,
  },
  {
    id: 'v-03', category: 'via', title: 'Vía cerrada: Alóag – Santo Domingo km 83',
    summary: 'Cerrada por deslizamientos de tierra según ECU 911 Portoviejo.',
    province: 'Santo Domingo de los Tsáchilas', city: 'km 83', address_or_ref: 'Alóag – Santo Domingo km 83',
    public_contact: 'ECU 911', operating_hours: null, items_or_capacity: 'Cerrada',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: false, verification_note: null,
    alternate_route: 'Las Mercedes – Los Bancos; Calacalí – La Independencia',
    source_name: 'ECU 911 Portoviejo', source_uri: 'https://x.com/ECU911PVO/status/2135340700812099884',
    published_at: '2026-12-22T06:44:00-05:00', is_public: true,
  },
  {
    id: 'v-04', category: 'via', title: 'Vías parcialmente habilitadas en Manabí',
    summary: 'Ayampe/La Rinconada (livianos), Puerto Cayo–Manta, Chamanga–Pedernales, Tosagua–Bahía, Rocafuerte–Tosagua, Canuto–Calceta y Santa Ana–Olmedo.',
    province: 'Manabí', city: 'Varios tramos', address_or_ref: 'Red vial provincial',
    public_contact: 'ECU 911', operating_hours: null, items_or_capacity: 'Parcialmente habilitadas',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'ECU 911 Portoviejo', source_uri: 'https://x.com/ECU911PVO/status/2135340700812099884',
    published_at: '2026-12-22T06:44:00-05:00', is_public: true,
  },
  {
    id: 'v-05', category: 'via', title: 'Vía cerrada: E15 San Vicente – Canoa (Briceño)',
    summary: 'Agua acumulada sobre el puente del río Napo. Reporte del 22-12 09:26 indicó nuevo cierre.',
    province: 'Manabí', city: 'Briceño', address_or_ref: 'E15 San Vicente – Canoa',
    public_contact: null, operating_hours: null, items_or_capacity: 'Cerrada',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: true,
    verification_note: 'Confirmar si ya fue reabierta.',
    alternate_route: 'E15 Canoa – Jama',
    source_name: 'Ministerio de Infraestructura y Transporte', source_uri: 'https://x.com/MIT_Ecuador/status/2135232432945430605',
    published_at: '2026-12-21T23:34:00-05:00', is_public: true,
  },
  {
    id: 'v-06', category: 'via', title: 'Vía cerrada: Ruta del Spondylus (Colonche)',
    summary: 'ECU 911 Coordinación Zonal 5-8 reporta cierre a la altura de la comuna Colonche.',
    province: 'Santa Elena', city: 'Colonche', address_or_ref: 'Ruta del Spondylus',
    public_contact: 'ECU 911', operating_hours: null, items_or_capacity: 'Cerrada',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'ECU 911 Zonal 5-8', source_uri: 'https://x.com/ecu911sambo/status/2135336663857385916',
    published_at: '2026-12-22T06:28:00-05:00', is_public: true,
  },
  {
    id: 'v-07', category: 'via', title: 'Cierre temporal: Guaranda – Balsapamba',
    summary: 'Cerrada desde las 07:00 del 22-12 en el tramo San Miguel – Balsapamba por limpieza.',
    province: 'Bolívar', city: 'San Miguel', address_or_ref: 'Guaranda – Balsapamba',
    public_contact: null, operating_hours: null, items_or_capacity: 'Cerrada temporalmente',
    confidence: 'alta', verification_status: 'verificado_oficial', needs_verification: true,
    verification_note: 'Confirmar reapertura tras labores de limpieza.',
    alternate_route: 'Echeandía – Guaranda',
    source_name: 'Ministerio de Infraestructura y Transporte', source_uri: 'https://x.com/MIT_Ecuador/status/2135209157447799054',
    published_at: '2026-12-21T22:01:00-05:00', is_public: true,
  },
  {
    id: 'v-08', category: 'alerta', title: 'Desbordamiento del río Burro y crecida del río Manta',
    summary: 'Sirenas en la madrugada del 22-12; Alcaldía de Manta pidió evacuar zonas bajas hacia lugares altos y seguros.',
    province: 'Manabí', city: 'Manta', address_or_ref: 'Río Burro / río Manta', public_contact: null, operating_hours: null,
    items_or_capacity: 'Evacuación preventiva', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Última Hora Ecuador', source_uri: 'https://x.com/UltimaHoraEC_/status/2135335356593512803',
    published_at: '2026-12-22T06:23:00-05:00', is_public: true,
  },
  {
    id: 'v-09', category: 'alerta', title: 'Río Daule supera umbral crítico (9,77 m)',
    summary: 'Desbordamiento reportado en zonas bajas de Santa Lucía, Guayas.',
    province: 'Guayas', city: 'Santa Lucía', address_or_ref: 'Río Daule', public_contact: null, operating_hours: null,
    items_or_capacity: null, confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Última Hora Ecuador', source_uri: 'https://x.com/UltimaHoraEC_/status/2135356714547372274',
    published_at: '2026-12-22T07:48:00-05:00', is_public: true,
  },
  {
    id: 'v-10', category: 'via', title: 'Puente Gemelo cerrado y vía Babahoyo – Jujan inundada',
    summary: 'Acumulaciones de 61 y 77 cm de agua; daño de ~100 m hacia La Unión por río Caracol.',
    province: 'Los Ríos', city: 'Babahoyo', address_or_ref: 'Puente Gemelo / vía Babahoyo – Jujan',
    public_contact: null, operating_hours: null, items_or_capacity: 'Cerrado',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: true,
    verification_note: 'Confirmar estado actualizado con ECU 911.',
    alternate_route: null, source_name: 'Tiempo Real', source_uri: 'https://x.com/TiempoRealEC/status/2135364872594448601',
    published_at: '2026-12-22T08:20:00-05:00', is_public: true,
  },
  {
    id: 'v-11', category: 'via', title: 'Desbordamiento de quebrada: Montecristi – Portoviejo',
    summary: 'Congestión vehicular pasando Duragas por lluvias de la madrugada.',
    province: 'Manabí', city: 'Montecristi', address_or_ref: 'Montecristi – Portoviejo (Duragas)',
    public_contact: null, operating_hours: null, items_or_capacity: 'Congestión / afectación',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'Oromar TV', source_uri: 'https://x.com/noticias_oromar/status/2135373271063568598',
    published_at: '2026-12-22T08:53:00-05:00', is_public: true,
  },
  {
    id: 'v-12', category: 'via', title: 'Desbordamiento en vía Ayampe – Puerto López',
    summary: 'Río sobre la vía; ECU 911 mantiene paso solo para vehículos livianos en Ayampe / La Rinconada.',
    province: 'Manabí', city: 'Ayampe / Puerto López', address_or_ref: 'Ayampe – Puerto López',
    public_contact: null, operating_hours: null, items_or_capacity: 'Paso restringido',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: true,
    verification_note: 'Confirmar nivel actual con ECU 911.',
    alternate_route: null, source_name: '@ValleriaMlndz', source_uri: 'https://x.com/ValleriaMlndz/status/2135373436289429641',
    published_at: '2026-12-22T08:54:00-05:00', is_public: true,
  },
  {
    id: 'v-13', category: 'via', title: 'Paso habilitado: E15 sector Cinco Cerros',
    summary: 'MIT confirmó circulación rehabilitada entre Manabí y Santa Elena.',
    province: 'Manabí', city: 'Cinco Cerros', address_or_ref: 'E15 Manabí – Santa Elena',
    public_contact: null, operating_hours: null, items_or_capacity: 'Habilitada',
    confidence: 'media', verification_status: 'reportado_medio', needs_verification: false, verification_note: null,
    alternate_route: null, source_name: 'Ecuador en Directo', source_uri: 'https://x.com/EcEnDirecto/status/2135367001551798688',
    published_at: '2026-12-22T08:29:00-05:00', is_public: true,
  },
  {
    id: 'v-14', category: 'alerta', title: 'Balance nacional: 23 ríos desbordados y 29 en aumento',
    summary: 'Hasta el 21-12: 86 fallecidos, 86 heridos, 310.691 impactados, 80.174 viviendas afectadas y 324 destruidas.',
    province: 'Nacional', city: 'Balance SNGR', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: '310.691 personas impactadas', confidence: 'media', verification_status: 'reportado_medio',
    needs_verification: false, verification_note: null, alternate_route: null,
    source_name: 'Diario Expreso', source_uri: 'https://x.com/Expresoec/status/2135371679320707113',
    published_at: '2026-12-22T08:47:00-05:00', is_public: true,
  },

  // ── 3 Casos protegidos (SOLO Fase 2, jamás en APIs/RSS/.lnd públicos) ────
  {
    id: 'd-01', category: 'protegido_fase_2', title: 'Caso protegido: búsqueda en San Vicente',
    summary: 'Registro reservado sin nombres, fotos ni contactos familiares. Requiere verificación humana oficial.',
    province: 'Manabí', city: 'San Vicente', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: null, confidence: 'media', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Flujo protegido Fase 2; no publicable en abierto.',
    alternate_route: null, source_name: 'Visionarias', source_uri: 'https://x.com/visionariasec/status/2135381473460896146',
    published_at: '2026-12-22T09:26:00-05:00', is_public: false,
  },
  {
    id: 'd-02', category: 'protegido_fase_2', title: 'Caso protegido: menor buscada en San Vicente',
    summary: 'Registro reservado sin datos personales ni familiares. Requiere coordinación exclusiva con autoridad.',
    province: 'Manabí', city: 'San Vicente', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: null, confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Flujo protegido Fase 2; no publicable en abierto.',
    alternate_route: null, source_name: 'Andersson Boscán', source_uri: 'https://x.com/AnderssonBoscan/status/2135152505486995657',
    published_at: '2026-12-21T18:10:00-05:00', is_public: false,
  },
  {
    id: 'd-03', category: 'protegido_fase_2', title: 'Balance nacional de desaparecidos (cifras por confirmar)',
    summary: 'Las cifras publicadas varían entre 3 y 4 según fecha de corte; validar con autoridad competente.',
    province: 'Nacional', city: 'Balance nacional', address_or_ref: null, public_contact: null, operating_hours: null,
    items_or_capacity: null, confidence: 'baja', verification_status: 'por_confirmar',
    needs_verification: true, verification_note: 'Flujo protegido Fase 2.',
    alternate_route: null, source_name: 'Última Hora Ecuador', source_uri: 'https://x.com/UltimaHoraEC_/status/2135382005562929517',
    published_at: '2026-12-22T09:28:00-05:00', is_public: false,
  },
];

export const PUBLIC_EL_NINO_RECORDS = EL_NINO_2026_RECORDS.filter((r) => r.is_public);
export const PROTECTED_EL_NINO_RECORDS = EL_NINO_2026_RECORDS.filter((r) => !r.is_public);
