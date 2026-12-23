export interface PickedPoint { lat: number; lng: number }

/** Con menos acercamiento, un toque puede caer a varias cuadras del lugar. */
export const PRECISE_ZOOM = 16;

/** Capital de cada provincia: por ahí empieza el mapa cuando se elige. */
export const PROVINCE_START: Record<string, [lat: number, lng: number]> = {
  Azuay: [-2.9, -79.005], Bolívar: [-1.593, -79.001], Cañar: [-2.74, -78.848], Carchi: [0.812, -77.717],
  Chimborazo: [-1.671, -78.648], Cotopaxi: [-0.933, -78.615], 'El Oro': [-3.258, -79.955], Esmeraldas: [0.968, -79.652],
  Galápagos: [-0.902, -89.61], Guayas: [-2.19, -79.888], Imbabura: [0.352, -78.118], Loja: [-3.993, -79.204],
  'Los Ríos': [-1.802, -79.534], Manabí: [-1.054, -80.453], 'Morona Santiago': [-2.308, -78.114], Napo: [-0.994, -77.814],
  Orellana: [-0.462, -76.987], Pastaza: [-1.487, -78.003], Pichincha: [-0.22, -78.512], 'Santa Elena': [-2.227, -80.858],
  'Santo Domingo de los Tsáchilas': [-0.253, -79.175], Sucumbíos: [0.085, -76.894], Tungurahua: [-1.242, -78.629],
  'Zamora Chinchipe': [-4.067, -78.955],
};

/** Los mismos límites que valida el servidor. */
export const isInEcuador = ({ lat, lng }: PickedPoint) => lat > -5.2 && lat < 1.8 && lng > -92.3 && lng < -75;

/** Lee lo que se copia de Google Maps: el enlace largo del lugar o los dos números. */
export function readPastedPoint(text: string): PickedPoint | null {
  const pair = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(text) // el lugar marcado
    ?? /[?&](?:q|query|destination|ll)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i.exec(text)
    ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text) // el centro de la pantalla
    ?? /^\s*\(?\s*(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)\s*\)?\s*$/.exec(text);
  const point = pair && { lat: Number(pair[1]), lng: Number(pair[2]) };
  return point && isInEcuador(point) ? point : null;
}
