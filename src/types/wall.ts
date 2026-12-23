export type WallKind = 'gente' | 'centro' | 'animo';

export const WALL_KINDS: { id: WallKind; label: string }[] = [
  { id: 'gente', label: 'Ayudé directo a la gente' },
  { id: 'centro', label: 'Llevé ayuda a un centro' },
  { id: 'animo', label: 'Solo quiero dar ánimo' },
];

export const WALL_MAX_PHOTOS = 3;

/** Lo que ve cualquiera en el muro. */
export interface WallPost {
  id: string;
  kind: WallKind;
  text: string;
  province: string;
  place: string;
  /** Vacío: la persona eligió ser anónima. */
  name: string;
  photos: number;
  created_at: string;
}

/** Lo que ve el equipo. */
export interface TeamWallPost extends WallPost {
  status: 'pendiente' | 'publicada';
  /** La persona permite que salga en el muro. Sin esto, solo la ve el equipo. */
  may_publish: boolean;
  /** Código de otro envío que trae la misma foto. */
  same_photo_as: string | null;
}
