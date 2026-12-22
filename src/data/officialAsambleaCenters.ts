import type { PreviewCenter } from '../types/sitedeck.ts';

export const ASAMBLEA_POSTER_ASSET = '/assets/aistudio/HaAbGfbWcAAINyO_335a7e05.jpeg';
export const ASAMBLEA_OFFICIAL_URL = 'https://www.asambleanacional.gob.ec';

interface AsambleaRow {
  slug: string;
  province: string;
  canton: string;
  address: string;
  lat: number;
  lng: number;
}

// 21 official Casas Legislativas extracted from the Asamblea Nacional graphic
// ("Ubicación de las Casas Legislativas - Centros de Acopio · Fenómeno de El Niño")
const ASAMBLEA_ROWS: AsambleaRow[] = [
  { slug: 'asamblea-azuay', province: 'Azuay', canton: 'Cuenca', address: 'Quinta Bolívar, Av. 24 de Mayo - Sector Puente de Gapal, 2do Piso', lat: -2.9126, lng: -79.0005 },
  { slug: 'asamblea-bolivar', province: 'Bolívar', canton: 'Guaranda', address: 'García Moreno y Sucre - Guaranda, 2do piso, Edif. Gobernación', lat: -1.5926, lng: -79.0010 },
  { slug: 'asamblea-canar', province: 'Cañar', canton: 'Azogues', address: 'Av. 16 de Abril y Babahoyo, Sector La Playa - Centro de Atención Ciudadana', lat: -2.7429, lng: -78.8465 },
  { slug: 'asamblea-carchi', province: 'Carchi', canton: 'Tulcán', address: 'Calle Pichincha y J. Olmedo, Edif. EmelNorte Tulcán, 2do piso', lat: 0.8118, lng: -77.7186 },
  { slug: 'asamblea-chimborazo', province: 'Chimborazo', canton: 'Riobamba', address: 'El Café del Tren, Calles Carabobo e/ Unidad Nacional y Daniel León Borja, Riobamba', lat: -1.6681, lng: -78.6542 },
  { slug: 'asamblea-cotopaxi', province: 'Cotopaxi', canton: 'Latacunga', address: 'Calle Quito y Marqués de Maensa - Centro de Atención Ciudadana', lat: -0.9338, lng: -78.6152 },
  { slug: 'asamblea-el-oro', province: 'El Oro', canton: 'Machala', address: 'Edif. Ex Predesur, 2do Piso alto, Calles Vela e/ 25 de Junio y Guayas (ref. afiche oficial Asamblea)', lat: -3.2591, lng: -79.9605 },
  { slug: 'asamblea-esmeraldas', province: 'Esmeraldas', canton: 'Esmeraldas', address: 'Av. del Pacífico C01 y Puerto Rico, Parroquia Luis Tello, Barrio Las Palmas, BB Bloque 1 EP FLOPEC', lat: 0.9854, lng: -79.6602 },
  { slug: 'asamblea-galapagos', province: 'Galápagos', canton: 'Santa Cruz', address: 'Puerto Ayora, Santa Cruz, Av. Isla Floreana y Cucube, Edif. Arcotel Subsuelo', lat: -0.7433, lng: -90.3125 },
  { slug: 'asamblea-guayas', province: 'Guayas', canton: 'Guayaquil', address: 'Edif. La Previsora, Av. 9 de Octubre y Malecón, Piso 15', lat: -2.1922, lng: -79.8812 },
  { slug: 'asamblea-imbabura', province: 'Imbabura', canton: 'Ibarra', address: 'Ibarra - Edif. La Previsora, 3er Piso Of. 313-314, Calle Juan de Velasco y Sánchez Sifuentes', lat: 0.3514, lng: -78.1187 },
  { slug: 'asamblea-loja', province: 'Loja', canton: 'Loja', address: 'Calles Bernardo Valdivieso y 10 de Agosto, 2do piso Edif. MIDUVI (Frente a Banco Pichincha)', lat: -3.9979, lng: -79.2022 },
  { slug: 'asamblea-los-rios', province: 'Los Ríos', canton: 'Babahoyo', address: 'PB Casa de la Cultura, Av. General Barahona e/ 9 de Noviembre y Jaime Roldós, Babahoyo', lat: -1.8022, lng: -79.5356 },
  { slug: 'asamblea-manabi', province: 'Manabí', canton: 'Portoviejo', address: 'Centro de Atención Ciudadana Portoviejo, Calle Los Nardos y Av. 15 de Abril (atrás ECU 911), PB', lat: -1.0558, lng: -80.4534 },
  { slug: 'asamblea-pastaza', province: 'Pastaza', canton: 'Puyo', address: 'PB de la Gobernación, Av. José Luis Tamayo y Diego de Vaca, junto al Parque Central', lat: -1.4841, lng: -78.0020 },
  { slug: 'asamblea-pichincha', province: 'Pichincha', canton: 'Quito', address: 'Plataforma Gubernamental de Desarrollo Social, Av. Quitumbe Ñan e/ Amaru Ñan y Lira Ñan, Bloque B, Of. 307', lat: -0.2896, lng: -78.5504 },
  { slug: 'asamblea-santa-elena', province: 'Santa Elena', canton: 'Salinas', address: 'Av. Carlos Espinoza Larrea e/ Quinta y Sexta, Vía Principal a Salinas (junto a U.E. Salinas Innova)', lat: -2.2229, lng: -80.9355 },
  { slug: 'asamblea-santo-domingo', province: 'Santo Domingo de los Tsáchilas', canton: 'Santo Domingo', address: 'Instalaciones SECAP, Av. Abraham Calazacón y Pallatanga, Urb. María de Lourdes', lat: -0.2542, lng: -79.1674 },
  { slug: 'asamblea-sucumbios', province: 'Sucumbíos', canton: 'Lago Agrio', address: 'Centro de Atención Ciudadana (C.A.C.), Av. Monseñor Gonzalo López Marañón y Av. Circunvalación, 2do piso', lat: 0.0884, lng: -76.8855 },
  { slug: 'asamblea-tungurahua', province: 'Tungurahua', canton: 'Ambato', address: 'Calle Sucre y Calle Castillo, Edif. Gobernación de Tungurahua, 3er piso', lat: -1.2412, lng: -78.6284 },
  { slug: 'asamblea-zamora-chinchipe', province: 'Zamora Chinchipe', canton: 'Zamora', address: 'Edificio de la Gobernación de Zamora Chinchipe, 1 piso, Calle José Luis Tamayo y Diego de Vaca (frente al parque central)', lat: -4.0668, lng: -78.9548 },
];

export const OFFICIAL_ASAMBLEA_CENTERS: PreviewCenter[] = ASAMBLEA_ROWS.map((row) => ({
  slug: row.slug,
  name: `Casa Legislativa de la Asamblea Nacional en ${row.province}`,
  entity_type: 'funcion_legislativa',
  sector: 'publico',
  province: row.province,
  canton: row.canton,
  address_line: row.address,
  operating_hours: 'Consultar horario provincial (afiche oficial Asamblea Nacional)',
  operational_status: 'activo',
  capacity_level: 'alta',
  latitude: row.lat,
  longitude: row.lng,
  official_source_url: ASAMBLEA_OFFICIAL_URL,
  source_label: 'Afiche Oficial Asamblea Nacional',
  verification_tier: 'oficial',
  last_confirmed_at: '2026-12-22T09:30:00-05:00',
  ttl_hours: 48,
  emergency_types: ['inundaciones', 'deslizamientos'],
  accepted_types: ['agua', 'alimentos', 'saneamiento', 'ropa', 'albergue', 'medicina'],
  needs: [
    { category: 'agua', item_name: 'Agua embotellada sellada', urgency: 'alta', quantity_needed: 'Según coordinación provincial' },
    { category: 'alimentos', item_name: 'Alimentos no perecibles', urgency: 'alta', quantity_needed: 'Recepción abierta' },
    { category: 'saneamiento', item_name: 'Kits de higiene y primera necesidad', urgency: 'media', quantity_needed: 'Recepción abierta' },
    { category: 'ropa', item_name: 'Calzado, botas de caucho y zapatos', urgency: 'media', quantity_needed: 'Recepción abierta' },
  ],
  media: [
    {
      url: ASAMBLEA_POSTER_ASSET,
      thumb_url: ASAMBLEA_POSTER_ASSET,
      caption: 'Afiche oficial de Casas Legislativas como centros de acopio',
      source: 'Asamblea Nacional del Ecuador',
      relevance: 1,
    },
  ],
  updates: [
    {
      type: 'Fuente oficial (Nivel 1)',
      time: '2026-12-22T09:30:00-05:00',
      message: `Punto registrado desde afiche oficial de la Asamblea Nacional — Casas Legislativas (${row.province}). Evidencia archivada en repositorio de fuentes.`,
    },
  ],
}));
