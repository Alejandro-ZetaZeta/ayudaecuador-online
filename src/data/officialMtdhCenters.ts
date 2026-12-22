import type { PreviewCenter } from '../types/sitedeck';

export const MTDH_2026_PDF_URL =
  'https://www.desarrollohumano.gob.ec/wp-content/uploads/2026/12/Puntos_de_Donacion_2026_FENOMENO_DEL_NINO_Lunes_a_Domingo_Horario_8_a_18_REGENERADO.pdf';

interface MtdhRow {
  slug: string;
  province: string;
  district: string;
  city: string;
  parish: string;
  address: string;
  lat: number;
  lng: number;
}

// 53 official public donation points extracted verbatim from the 5-page PDF
// published by Ministerio de Trabajo y Desarrollo Humano (MTDH) — Lunes a Domingo 08:00 a 18:00.
const MTDH_ROWS: MtdhRow[] = [
  // Page 1
  { slug: 'mtdh-azuay-cuenca-sucre', province: 'Azuay', district: 'Azuay', city: 'Cuenca', parish: 'Sucre', address: 'Remigio Crespo y Los Ríos', lat: -2.9052, lng: -79.0123 },
  { slug: 'mtdh-azuay-gualaceo', province: 'Azuay', district: 'Distrito Tipo A Gualaceo', city: 'Gualaceo', parish: 'Gualaceo', address: 'Av. Loja y Av. Sucre', lat: -2.8919, lng: -78.7782 },
  { slug: 'mtdh-azuay-paute', province: 'Azuay', district: 'Distrito Tipo A Gualaceo', city: 'Paute', parish: 'Paute', address: 'Unidad de Desarrollo Social del GAD Municipal de Paute, calle Luntur y Av. Interoceánica', lat: -2.7795, lng: -78.7606 },
  { slug: 'mtdh-bolivar-guaranda', province: 'Bolívar', district: 'Bolívar', city: 'Guaranda', parish: 'Veintimilla', address: 'Eloy Alfaro y Azuay', lat: -1.5903, lng: -79.0005 },
  { slug: 'mtdh-chimborazo-riobamba-gobernacion', province: 'Chimborazo', district: 'Chimborazo', city: 'Riobamba', parish: 'Maldonado', address: 'Gobernación de Chimborazo, calle Primera Constituyente y 5 de Junio', lat: -1.6708, lng: -78.6478 },
  { slug: 'mtdh-chimborazo-riobamba-plaza-alfaro', province: 'Chimborazo', district: 'Chimborazo', city: 'Riobamba', parish: 'Lizarzaburu', address: 'Plaza Alfaro, Av. Daniel León Borja y Pasaje Espectador', lat: -1.6635, lng: -78.6546 },
  { slug: 'mtdh-chimborazo-riobamba-mtdh', province: 'Chimborazo', district: 'Chimborazo', city: 'Riobamba', parish: 'Maldonado', address: 'Dirección Provincial del MTDH, calle Palmeras y Junín', lat: -1.6752, lng: -78.6562 },
  { slug: 'mtdh-cotopaxi-latacunga', province: 'Cotopaxi', district: 'Cotopaxi', city: 'Latacunga', parish: 'Ignacio Flores', address: 'Sánchez de Orellana 5751 y Luis Fernando Ruiz', lat: -0.9355, lng: -78.6134 },
  { slug: 'mtdh-tungurahua-ambato-gobernacion', province: 'Tungurahua', district: 'Tungurahua', city: 'Ambato', parish: 'La Matriz', address: 'Calle Mariano Castillo y Antonio José de Sucre (Gobernación de Tungurahua)', lat: -1.2414, lng: -78.6288 },
  { slug: 'mtdh-tungurahua-ambato-caracol', province: 'Tungurahua', district: 'Tungurahua', city: 'Ambato', parish: 'Atocha - Ficoa', address: 'Centro Comercial Caracol, Av. Los Guaytambos y calle Montalvo', lat: -1.2369, lng: -78.6345 },
  { slug: 'mtdh-esmeraldas-centro', province: 'Esmeraldas', district: 'Esmeraldas', city: 'Esmeraldas', parish: 'Esmeraldas', address: 'Bolívar entre Juan Montalvo y Rocafuerte', lat: 0.9682, lng: -79.6517 },
  { slug: 'mtdh-esmeraldas-san-lorenzo', province: 'Esmeraldas', district: 'Distrito Tipo B San Lorenzo', city: 'San Lorenzo', parish: 'San Lorenzo', address: 'Barrio Nuevo Horizontes, Av. Armada Nacional y Tácito Ortiz', lat: 1.2863, lng: -78.8351 },
  { slug: 'mtdh-guayas-guayaquil-zonal', province: 'Guayas', district: 'Guayas', city: 'Guayaquil', parish: 'Tarqui', address: 'Edificio Gobierno Zonal, Av. Francisco de Orellana y Justino Cornejo', lat: -2.1592, lng: -79.8981 },
  { slug: 'mtdh-guayas-guayaquil-centro-sur', province: 'Guayas', district: 'Distrito Tipo A Guayaquil Centro-Sur', city: 'Guayaquil', parish: 'Ximena', address: 'Illingworth 112 entre Pichincha y Malecón', lat: -2.1951, lng: -79.8819 },
  // Page 2
  { slug: 'mtdh-guayas-duran', province: 'Guayas', district: 'Distrito Tipo B Durán', city: 'Durán', parish: 'Eloy Alfaro', address: 'Av. Amazonas y calle Chone', lat: -2.1714, lng: -79.8396 },
  { slug: 'mtdh-guayas-nobol', province: 'Guayas', district: 'Distrito Tipo A Salitre', city: 'Nobol', parish: 'Narcisa de Jesús', address: 'Fundación Amazonas del Ecuador, Av. Río Amazonas y Roberto Núñez', lat: -1.9114, lng: -80.0258 },
  { slug: 'mtdh-guayas-milagro', province: 'Guayas', district: 'Distrito Tipo A Milagro', city: 'Milagro', parish: 'Milagro', address: 'Av. 17 de Septiembre y Av. Cristóbal Colón', lat: -2.1342, lng: -79.5942 },
  { slug: 'mtdh-guayas-el-empalme', province: 'Guayas', district: 'Distrito Tipo A El Empalme', city: 'El Empalme', parish: 'Velasco Ibarra', address: 'Vía Manabí, ciudadela San Miguel, frente a Mi Comisariato', lat: -1.0419, lng: -79.6331 },
  { slug: 'mtdh-santo-domingo-parque-madre', province: 'Santo Domingo de los Tsáchilas', district: 'Santo Domingo de los Tsáchilas', city: 'Santo Domingo', parish: 'Abraham Calazacón', address: 'Vía a Quevedo km 1, sector Parque de la Madre', lat: -0.2588, lng: -79.1806 },
  { slug: 'mtdh-el-oro-machala', province: 'El Oro', district: 'El Oro', city: 'Machala', parish: 'Machala', address: 'Boyacá y Palmeras', lat: -3.2581, lng: -79.9554 },
  { slug: 'mtdh-el-oro-el-guabo', province: 'El Oro', district: 'El Oro', city: 'El Guabo', parish: 'El Guabo', address: 'Av. El Ejército entre Carchi y Sucre', lat: -3.2435, lng: -79.8312 },
  { slug: 'mtdh-el-oro-pasaje', province: 'El Oro', district: 'El Oro', city: 'Pasaje', parish: 'Pasaje', address: 'Plaza San Antonio', lat: -3.3256, lng: -79.8069 },
  { slug: 'mtdh-el-oro-huaquillas', province: 'El Oro', district: 'El Oro', city: 'Huaquillas', parish: 'Milton Reyes', address: 'Cdla. Primero de Mayo, calle 10 de Agosto entre Carchi e Imbabura', lat: -3.4754, lng: -80.2308 },
  { slug: 'mtdh-el-oro-santa-rosa', province: 'El Oro', district: 'Distrito Tipo A Piñas', city: 'Santa Rosa', parish: 'Santa Rosa', address: 'Calle Franco Romero Loayza', lat: -3.4488, lng: -79.9595 },
  // Page 3
  { slug: 'mtdh-el-oro-pinas', province: 'El Oro', district: 'Distrito Tipo A Piñas', city: 'Piñas', parish: 'Piñas', address: 'Av. Kennedy, intersección García Moreno y Av. Ocho de Noviembre', lat: -3.6812, lng: -79.6808 },
  { slug: 'mtdh-loja-san-sebastian', province: 'Loja', district: 'Dirección Provincial de Loja', city: 'Loja', parish: 'San Sebastián', address: 'Lauro Guerrero y Venezuela', lat: -4.0012, lng: -79.2016 },
  { slug: 'mtdh-loja-calvas', province: 'Loja', district: 'Distrito Tipo A Calvas', city: 'Calvas', parish: 'Chile', address: 'Centenario y Carrera Chile', lat: -4.3279, lng: -79.5554 },
  { slug: 'mtdh-los-rios-babahoyo', province: 'Los Ríos', district: 'Dirección Provincial', city: 'Babahoyo', parish: 'Clemente Baquerizo', address: 'General Barona entre Olmedo y Mejía', lat: -1.8019, lng: -79.5344 },
  { slug: 'mtdh-los-rios-quevedo', province: 'Los Ríos', district: 'Distrito Tipo A Quevedo', city: 'Quevedo', parish: 'Quevedo', address: 'Calle 2da. y La "C"', lat: -1.0286, lng: -79.4635 },
  { slug: 'mtdh-morona-santiago-huamboya', province: 'Morona Santiago', district: 'Morona Santiago', city: 'Huamboya', parish: 'Huamboya', address: '16 de Octubre y Tres Fundadores', lat: -1.9642, lng: -77.9688 },
  { slug: 'mtdh-zamora-chinchipe-yantzaza', province: 'Zamora Chinchipe', district: 'Zamora Chinchipe', city: 'Yantzaza', parish: 'Yantzaza', address: 'Armando Arias y Av. Iván Riofrío', lat: -3.8292, lng: -78.7606 },
  { slug: 'mtdh-napo-tena', province: 'Napo', district: 'Napo', city: 'Tena', parish: 'Tena', address: 'Av. Pano y Víctor Hugo San Miguel, diagonal a Servientrega', lat: -0.9938, lng: -77.8129 },
  { slug: 'mtdh-orellana-el-coca', province: 'Orellana', district: 'Orellana', city: 'Francisco de Orellana', parish: 'El Coca', address: 'Enrique Castillo y Quito', lat: -0.4665, lng: -76.9872 },
  { slug: 'mtdh-pastaza-puyo', province: 'Pastaza', district: 'Pastaza', city: 'Puyo', parish: 'Puyo', address: 'Av. Ceslao Marín y Vicente Rocafuerte', lat: -1.4837, lng: -78.0026 },
  { slug: 'mtdh-pichincha-quito-mariscal', province: 'Pichincha', district: 'Pichincha', city: 'Quito', parish: 'Mariscal', address: 'Av. 6 de Diciembre y Wilson', lat: -0.2016, lng: -78.4902 },
  // Page 4
  { slug: 'mtdh-pichincha-quito-sur', province: 'Pichincha', district: 'Distrito Tipo B Quito Sur', city: 'Quito', parish: 'Eloy Alfaro', address: 'Av. Teniente Hugo Ortiz y Quevedo', lat: -0.2562, lng: -78.5284 },
  { slug: 'mtdh-pichincha-quito-norte', province: 'Pichincha', district: 'Distrito Tipo B Quito Norte', city: 'Quito', parish: 'Iñaquito', address: 'Veracruz y Pedro Bedón', lat: -0.1558, lng: -78.4926 },
  { slug: 'mtdh-canar-azogues', province: 'Cañar', district: 'Cañar', city: 'Azogues', parish: 'Azogues', address: 'Luis Cordero Z 7-211 entre Solano y Serrano', lat: -2.7397, lng: -78.8486 },
  { slug: 'mtdh-canar-la-troncal', province: 'Cañar', district: 'Cañar', city: 'La Troncal', parish: 'La Troncal', address: 'El Zafrero entre Manuel de J. Calle y Ángel María Iglesias', lat: -2.4236, lng: -79.3398 },
  { slug: 'mtdh-carchi-tulcan-bosque', province: 'Carchi', district: 'Carchi', city: 'Tulcán', parish: 'González Suárez', address: 'Barrio El Bosque, Av. Los Álamos y Los Olivos', lat: 0.8054, lng: -77.7219 },
  { slug: 'mtdh-carchi-tulcan-cacet', province: 'Carchi', district: 'Carchi', city: 'Tulcán', parish: 'González Suárez', address: 'Fuera de la CACET, calles Bolívar y Atahualpa', lat: 0.8112, lng: -77.7176 },
  { slug: 'mtdh-carchi-tulcan-ecu911', province: 'Carchi', district: 'Carchi', city: 'Tulcán', parish: 'Tulcán', address: 'Fuera del ECU 911, Av. Veintimilla', lat: 0.8148, lng: -77.7145 },
  { slug: 'mtdh-sucumbios-lago-agrio', province: 'Sucumbíos', district: 'Sucumbíos', city: 'Lago Agrio', parish: 'Nueva Loja', address: 'Entrada principal de la Dirección Provincial de Sucumbíos del MTDH, oficina cooperante del Equipo', lat: 0.0847, lng: -76.8828 },
  { slug: 'mtdh-santa-elena-salinas', province: 'Santa Elena', district: 'Santa Elena', city: 'Salinas', parish: 'José Luis Tamayo', address: 'Av. Carlos Espinoza Larrea (entre calles 4ta. y 5ta.), vía a La Libertad-Salinas', lat: -2.2236, lng: -80.9312 },
  // Page 5
  { slug: 'mtdh-imbabura-otavalo', province: 'Imbabura', district: 'Imbabura', city: 'Otavalo', parish: 'San Luis', address: 'CDI Enrique Garcés, calle Pedro Narváez 7-02 y María Pijal, sector Jacinto Collaguazo, primera etapa', lat: 0.2346, lng: -78.2625 },
  { slug: 'mtdh-imbabura-cotacachi', province: 'Imbabura', district: 'Imbabura', city: 'Cotacachi', parish: 'Sagrario', address: 'CDI Santa Teresita, calle 24 de Mayo y Salinas', lat: 0.3011, lng: -78.2643 },
  { slug: 'mtdh-imbabura-atuntaqui', province: 'Imbabura', district: 'Imbabura', city: 'Antonio Ante', parish: 'Atuntaqui', address: 'CDI Santa Catalina de Laburé, calle Arturo Pérez y Av. Julio Miguel Aguinaga', lat: 0.3338, lng: -78.2131 },
  { slug: 'mtdh-imbabura-ibarra-jaramillo', province: 'Imbabura', district: 'Imbabura', city: 'Ibarra', parish: 'El Sagrario', address: 'CDI Jaramillo Pérez, calle Borrero y Rocafuerte, esquina', lat: 0.3517, lng: -78.1223 },
  { slug: 'mtdh-imbabura-ibarra-quito13', province: 'Imbabura', district: 'Imbabura', city: 'San Miguel de Ibarra', parish: 'San Miguel de Ibarra', address: 'Calles Quito y 13 de Abril, diagonal a la Policía Judicial', lat: 0.3489, lng: -78.1258 },
  { slug: 'mtdh-manabi-portoviejo', province: 'Manabí', district: 'Manabí', city: 'Portoviejo', parish: 'Portoviejo', address: 'Prolongación de la Av. Manabí y Río Amazonas', lat: -1.0518, lng: -80.4648 },
  { slug: 'mtdh-manabi-bahia-caraquez', province: 'Manabí', district: 'Distrito Tipo A Jama', city: 'Bahía de Caráquez', parish: 'Bahía', address: 'Malecón Alberto Santos y 3 de Noviembre', lat: -0.6004, lng: -80.4237 },
  { slug: 'mtdh-manabi-chone', province: 'Manabí', district: 'Distrito Tipo A Chone', city: 'Chone', parish: 'Chone', address: 'Av. Marcos Aray Dueñas, barrio Santa Martha', lat: -0.6982, lng: -80.0936 },
  { slug: 'mtdh-manabi-manta-los-esteros', province: 'Manabí', district: 'Distrito Tipo A Manta', city: 'Manta', parish: 'Los Esteros', address: 'Barrio San Agustín y calle Oliva Miranda, Espacio Integral Familiar (MIES). Código: 28M2+V6P', lat: -0.9522, lng: -80.7034 },
];

export const OFFICIAL_MTDH_CENTERS: PreviewCenter[] = MTDH_ROWS.map((row) => ({
  slug: row.slug,
  name: `Punto oficial MTDH en ${row.city}${row.parish === row.city ? '' : `, ${row.parish}`}`,
  entity_type: 'ministerio',
  sector: 'publico',
  province: row.province,
  canton: row.city,
  address_line: `${row.address}, parroquia ${row.parish}`,
  operating_hours: 'Lunes a Domingo 08h00 a 18h00',
  operational_status: 'activo',
  capacity_level: 'alta',
  latitude: row.lat,
  longitude: row.lng,
  official_source_url: MTDH_2026_PDF_URL,
  source_label: 'PDF Oficial MTDH 2026',
  verification_tier: 'oficial',
  last_confirmed_at: '2026-12-22T09:30:00-05:00',
  ttl_hours: 48,
  emergency_types: ['inundaciones', 'deslizamientos'],
  accepted_types: ['agua', 'alimentos', 'saneamiento', 'ropa', 'albergue', 'medicina'],
  needs: [
    { category: 'agua', item_name: 'Agua embotellada sellada', urgency: 'alta', quantity_needed: 'Según demanda distrital' },
    { category: 'alimentos', item_name: 'Alimentos no perecibles (kits familiares)', urgency: 'alta', quantity_needed: 'Según demanda distrital' },
    { category: 'saneamiento', item_name: 'Artículos de aseo, pañales y repelentes', urgency: 'media', quantity_needed: 'Recepción abierta' },
    { category: 'ropa', item_name: 'Calzado, botas de caucho y zapatos', urgency: 'media', quantity_needed: 'Recepción abierta' },
  ],
  updates: [
    {
      type: 'Fuente oficial',
      time: '2026-12-22T09:30:00-05:00',
      message: `Punto habilitado por el Ministerio de Trabajo y Desarrollo Humano (${row.district}) — Campaña "Juntos ante el Fenómeno de El Niño".`,
    },
  ],
}));
