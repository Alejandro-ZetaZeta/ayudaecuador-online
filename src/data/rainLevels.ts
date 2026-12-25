/**
 * Niveles de lluvia al día según la tabla «Cantidad estimada de precipitación diaria» del INAMHI (Advertencia N.º 94).
 * La tabla usa milímetros enteros: el valor se redondea antes de comparar.
 */
export const INAMHI_TABLE = 'https://www.inamhi.gob.ec/pronostico/advertencia.pdf';

/** De mayor a menor. «Crítico» no está: también supone vientos y rayos, y el pronóstico solo trae lluvia. */
export const RAIN_LEVELS = ['muy_alto', 'alto', 'medio'] as const;
export type RainLevel = (typeof RAIN_LEVELS)[number];

/** Desde cuántos milímetros empieza cada nivel. */
export type RainCuts = Record<RainLevel, number>;
const LITORAL_E_INSULAR: RainCuts = { medio: 10, alto: 19, muy_alto: 42 };
const INTERANDINA: RainCuts = { medio: 8, alto: 12, muy_alto: 28 };
const AMAZONIA: RainCuts = { medio: 22, alto: 32, muy_alto: 55 };

export const RAIN_CUTS: Record<string, RainCuts> = {
  'El Oro': LITORAL_E_INSULAR, Esmeraldas: LITORAL_E_INSULAR, Galápagos: LITORAL_E_INSULAR, Guayas: LITORAL_E_INSULAR,
  'Los Ríos': LITORAL_E_INSULAR, Manabí: LITORAL_E_INSULAR, 'Santa Elena': LITORAL_E_INSULAR,
  'Santo Domingo de los Tsáchilas': LITORAL_E_INSULAR,
  Azuay: INTERANDINA, Bolívar: INTERANDINA, Cañar: INTERANDINA, Carchi: INTERANDINA, Chimborazo: INTERANDINA,
  Cotopaxi: INTERANDINA, Imbabura: INTERANDINA, Loja: INTERANDINA, Pichincha: INTERANDINA, Tungurahua: INTERANDINA,
  'Morona Santiago': AMAZONIA, Napo: AMAZONIA, Orellana: AMAZONIA, Pastaza: AMAZONIA, Sucumbíos: AMAZONIA,
  'Zamora Chinchipe': AMAZONIA,
};

/** `null` es «por debajo de medio». No significa que no haya peligro, y así se tiene que mostrar. */
export function rainLevel(province: string, mm: number): RainLevel | null {
  const cuts = RAIN_CUTS[province];
  return RAIN_LEVELS.find((level) => Math.round(mm) >= cuts[level]) ?? null;
}
