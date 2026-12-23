export const RIGHTS = [
  { id: 'acceso', label: 'Ver mis datos' },
  { id: 'rectificacion', label: 'Corregir mis datos' },
  { id: 'actualizacion', label: 'Actualizar mis datos' },
  { id: 'eliminacion', label: 'Borrar mis datos' },
  { id: 'oposicion', label: 'Oponerme a que los usen' },
  { id: 'suspension', label: 'Suspender su uso' },
  { id: 'portabilidad', label: 'Recibir una copia para llevarla a otro lado' },
  { id: 'revocatoria', label: 'Retirar mi consentimiento' },
  { id: 'decision_automatica', label: 'Que una persona revise una decisión automática' },
] as const;

export const RIGHTS_SCOPES = [
  { id: 'general', label: 'Todo, o no estoy seguro' },
  { id: 'help_request', label: 'Un pedido de ayuda o reporte' },
  { id: 'reunification', label: 'Búsqueda de una persona o mascota' },
  { id: 'donations', label: 'Una donación' },
  { id: 'volunteers', label: 'Mi registro de voluntariado' },
  { id: 'citizen_report', label: 'El muro o información que envié' },
  { id: 'center_application', label: 'La postulación de un centro' },
  { id: 'center_staff', label: 'Mis datos como personal de un centro' },
] as const;

export const RIGHTS_STATUS = { nueva: 'Nueva', en_tramite: 'En trámite', respondida: 'Respondida' } as const;
export type RightsStatus = keyof typeof RIGHTS_STATUS;

export interface RightsRequest {
  folio: string;
  right_type: string;
  subject_scope: string;
  requester_name: string;
  requester_email: string;
  reference: string | null;
  details: string;
  consent_version: string;
  status: RightsStatus;
  /** Qué se hizo, para poder demostrarlo. Obligatorio al responder. */
  resolution: string;
  created_at: string;
  due_at: string;
  updated_at: string;
}
