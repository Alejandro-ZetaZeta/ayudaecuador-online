export const TIP_TIMES = ['Ahora', 'Hace menos de una hora', 'Hoy, hace más de una hora'];
export const TIP_GARMENTS = ['Camiseta', 'Camisa', 'Buzo', 'Chompa', 'Vestido', 'Pantalón', 'Falda', 'Otra', 'No sé'];
export const TIP_COLORS = ['Azul', 'Blanco', 'Negro', 'Rojo', 'Verde', 'Gris', 'Amarillo', 'Rosado', 'Otro', 'No sé'];

export interface SightingTip {
  province: string;
  canton: string;
  sector: string;
  when: string;
  garment: string;
  color: string;
}

export interface TipReceipt {
  state: 'saved' | 'received' | 'withdrawn';
  receiver: string;
  saved_at: string;
  expires_at: string;
  received_at?: string;
}

export interface PendingTip {
  id: string;
  saved_at: string;
  expires_at: string;
}
