import { LOPDP_CONSENT_VERSION, LOPDP_CONSENT_VERSIONS } from '../src/types/consent.ts';

export { LOPDP_CONSENT_VERSION };

export interface ConsentRecord {
  version: string;
  accepted_at: string;
}

/**
 * Constancia de que la persona aceptó el aviso. Si falta, el envío entra igual y queda sin constancia:
 * los formularios guardados sin conexión en versiones anteriores no la traen, y no se pierde un registro por eso.
 */
export function readConsent(body: unknown): ConsentRecord | undefined {
  const accepted = (body as { lopdp_consent_accepted?: unknown } | null)?.lopdp_consent_accepted === true;
  return accepted ? { version: LOPDP_CONSENT_VERSION, accepted_at: new Date().toISOString() } : undefined;
}

export function readQuickReportConsent(body: Record<string, unknown>): ConsentRecord | undefined {
  const consent = readConsent(body);
  if (!consent) return undefined;
  const version = LOPDP_CONSENT_VERSIONS.find((published) => published === body.lopdp_consent_version);
  return { ...consent, version: version ?? 'desconocida' };
}
