import { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';

interface LopdpPrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

interface PolicySummary {
  framework: string;
  consent_version: string;
  dpo_contact: string;
  safeguards: string[];
  arco_sla_business_days: number;
}

export default function LopdpPrivacyModal({ open, onClose }: LopdpPrivacyModalProps) {
  const [policy, setPolicy] = useState<PolicySummary | null>(null);
  const [rightType, setRightType] = useState('acceso');
  const [subjectScope, setSubjectScope] = useState('center_application');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [referenceUuid, setReferenceUuid] = useState('');
  const [details, setDetails] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    folio: string;
    due_at: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open || policy) return;
    fetch('/api/public/lopdp/policy')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.framework) setPolicy(data);
      })
      .catch(() => {
        // Fallback silencioso a textos base integrados
      });
  }, [open, policy]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setReceipt(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/lopdp/arco-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          right_type: rightType,
          subject_scope: subjectScope,
          requester_name: requesterName,
          requester_email: requesterEmail,
          reference_uuid: referenceUuid || undefined,
          details,
          lopdp_consent_accepted: consentAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo registrar la solicitud ARCO+.');
        return;
      }
      setReceipt({
        folio: data.folio,
        due_at: data.due_at,
        message: data.message,
      });
      setRequesterName('');
      setRequesterEmail('');
      setReferenceUuid('');
      setDetails('');
      setConsentAccepted(false);
    } catch {
      setErrorMsg('Error de red al enviar la solicitud ARCO+.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-stone-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 text-xs">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-emerald-800 font-semibold">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Cumplimiento LOPDP del Ecuador · Versión {policy?.consent_version || 'lopdp-ec-2026.1'}</span>
            </div>
            <h2 className="text-lg font-bold text-stone-950 mt-0.5">
              Privacidad, Seguridad de Datos y Derechos ARCO+
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar aviso LOPDP"
            className="p-2 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-stone-700">
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-1.5">
            <div className="font-bold text-stone-950">Minimización y Cero-PII en Feeds</div>
            <p className="leading-relaxed">
              Los feeds públicos, GeoJSON y LANDDY (<code className="font-mono">.lnd</code>) solo exponen datos de puntos de acopio verificados. Jamás publican cédulas, RUC, correos, teléfonos personales ni IPs.
            </p>
          </div>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-1.5">
            <div className="font-bold text-stone-950 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>Cifrado, Bóveda y Retención (90 días)</span>
            </div>
            <p className="leading-relaxed">
              Cifrado AES-256 en reposo, registros IP con resumen HMAC-SHA256, remoción de metadatos EXIF en fotografías y anonimización automática programada tras 90 días.
            </p>
          </div>
        </div>

        {policy?.safeguards && (
          <div className="rounded-lg border border-stone-200 bg-white p-3.5 space-y-1.5">
            <div className="font-semibold text-stone-900">
              Delegado / Contacto de Privacidad: <span className="font-mono text-emerald-800">{policy.dpo_contact}</span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-stone-600">
              {policy.safeguards.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 border-t border-stone-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-stone-950">
              Formulario Oficial de Derechos ARCO+ (LOPDP Ecuador)
            </h3>
            <span className="text-stone-500 font-mono">Plazo legal: 15 días hábiles</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="arco-right" className="block font-medium text-stone-700 mb-1">
                Derecho a ejercer
              </label>
              <select
                id="arco-right"
                value={rightType}
                onChange={(e) => setRightType(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
              >
                <option value="acceso">Acceso a mis datos</option>
                <option value="rectificacion">Rectificación</option>
                <option value="actualizacion">Actualización</option>
                <option value="eliminacion">Eliminación / Supresión</option>
                <option value="oposicion">Oposición al tratamiento</option>
                <option value="portabilidad">Portabilidad</option>
                <option value="revocatoria">Revocatoria del consentimiento</option>
              </select>
            </div>
            <div>
              <label htmlFor="arco-scope" className="block font-medium text-stone-700 mb-1">
                Ámbito de registro
              </label>
              <select
                id="arco-scope"
                value={subjectScope}
                onChange={(e) => setSubjectScope(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
              >
                <option value="center_application">Postulación de centro</option>
                <option value="citizen_report">Reporte ciudadano</option>
                <option value="center_staff">Personal de centro verificado</option>
                <option value="general">Consulta general</option>
              </select>
            </div>
            <div>
              <label htmlFor="arco-name" className="block font-medium text-stone-700 mb-1">
                Nombre completo del titular
              </label>
              <input
                id="arco-name"
                required
                minLength={3}
                maxLength={150}
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="Nombre y apellido"
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="arco-email" className="block font-medium text-stone-700 mb-1">
                Correo electrónico de respuesta
              </label>
              <input
                id="arco-email"
                type="email"
                required
                maxLength={190}
                value={requesterEmail}
                onChange={(e) => setRequesterEmail(e.target.value)}
                placeholder="titular@dominio.ec"
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label htmlFor="arco-uuid" className="block font-medium text-stone-700 mb-1">
              UUID o folio de referencia (opcional)
            </label>
            <input
              id="arco-uuid"
              maxLength={36}
              value={referenceUuid}
              onChange={(e) => setReferenceUuid(e.target.value)}
              placeholder="Ej: 550e8400-e29b-41d4-a716-446655440000"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label htmlFor="arco-details" className="block font-medium text-stone-700 mb-1">
              Detalle de la solicitud
            </label>
            <textarea
              id="arco-details"
              required
              minLength={10}
              maxLength={2000}
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Especifica qué datos deseas consultar, rectificar o suprimir conforme a la LOPDP."
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 rounded border-stone-300 text-emerald-700"
            />
            <span>
              Confirmo ser el titular o representante autorizado de los datos y acepto el tratamiento exclusivamente para tramitar esta solicitud ARCO+.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-stone-900 text-white font-semibold hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Registrando solicitud...' : 'Registrar Solicitud ARCO+'}
          </button>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800 font-medium">
              {errorMsg}
            </div>
          )}

          {receipt && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950 space-y-1">
              <div className="font-bold">
                Solicitud registrada · Folio <span className="font-mono">{receipt.folio}</span>
              </div>
              <div>{receipt.message}</div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
