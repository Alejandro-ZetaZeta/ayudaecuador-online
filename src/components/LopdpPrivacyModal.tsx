import { useEffect, useState } from 'react';
import { Actions, Button, Check, Dialog, Fields, Notice, Section, SelectField, TextAreaField, TextField } from './ui/admin';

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
    <Dialog open onClose={onClose} title="Privacidad de datos" width="46rem">
      <Section hint={`Cumplimiento LOPDP del Ecuador. Versión ${policy?.consent_version || 'lopdp-ec-2026.1'}.`}>
        <div className="grid gap-2">
          <h3 className="pub-h3">Qué se publica</h3>
          <p>Los feeds públicos, GeoJSON y LANDDY (.lnd) solo exponen datos de puntos de acopio verificados. Jamás publican cédulas, RUC, correos, teléfonos personales ni IPs.</p>
        </div>
        <div className="grid gap-2">
          <h3 className="pub-h3">Cifrado y retención de 90 días</h3>
          <p>Cifrado AES-256 en reposo, registros IP con resumen HMAC-SHA256, remoción de metadatos EXIF en fotografías y anonimización automática programada tras 90 días.</p>
        </div>
        {policy?.safeguards && (
          <div className="grid gap-2">
            <h3 className="pub-h3">Garantías</h3>
            <ul className="grid gap-2 list-disc pl-6">{policy.safeguards.map((item) => <li key={item}>{item}</li>)}</ul>
            <p>Delegado o contacto de privacidad: <strong className="break-all">{policy.dpo_contact}</strong></p>
          </div>
        )}
      </Section>

      <Section title="Ejercer tus derechos (ARCO+)" hint={`Formulario oficial de la LOPDP Ecuador. Plazo legal: ${policy?.arco_sla_business_days ?? 15} días hábiles.`}>
        {receipt ? (
          <Notice tone="success" title={`Solicitud registrada: ${receipt.folio}`} live="status"><p>{receipt.message}</p></Notice>
        ) : (
          <form onSubmit={handleSubmit} className="adm-section">
            <Fields two>
              <SelectField label="Derecho" value={rightType} onChange={(e) => setRightType(e.target.value)}>
                <option value="acceso">Acceso a mis datos</option>
                <option value="rectificacion">Rectificación</option>
                <option value="actualizacion">Actualización</option>
                <option value="eliminacion">Eliminación o supresión</option>
                <option value="oposicion">Oposición al tratamiento</option>
                <option value="portabilidad">Portabilidad</option>
                <option value="revocatoria">Revocatoria del consentimiento</option>
              </SelectField>
              <SelectField label="Sobre qué registro" value={subjectScope} onChange={(e) => setSubjectScope(e.target.value)}>
                <option value="center_application">Postulación de centro</option>
                <option value="citizen_report">Reporte ciudadano</option>
                <option value="center_staff">Personal de centro verificado</option>
                <option value="general">Consulta general</option>
              </SelectField>
              <TextField label="Nombre completo del titular" required minLength={3} maxLength={150} autoComplete="name" value={requesterName} onChange={(e) => setRequesterName(e.target.value)} />
              <TextField label="Correo para responderte" type="email" required maxLength={190} autoComplete="email" value={requesterEmail} onChange={(e) => setRequesterEmail(e.target.value)} />
              <div className="adm-wide"><TextAreaField label="Detalle de la solicitud" hint="Qué datos quieres consultar, rectificar o suprimir." required minLength={10} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} /></div>
              <div className="adm-wide"><TextField label="Folio o código de referencia (opcional)" maxLength={36} value={referenceUuid} onChange={(e) => setReferenceUuid(e.target.value)} /></div>
              <div className="adm-wide">
                <Check
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  label="Confirmo ser el titular o representante autorizado de los datos y acepto el tratamiento exclusivamente para tramitar esta solicitud ARCO+."
                />
              </div>
            </Fields>
            {errorMsg && <Notice tone="danger" title={errorMsg} live="alert" />}
            <Actions><Button type="submit" busy={submitting}>{submitting ? 'Registrando…' : 'Enviar solicitud'}</Button></Actions>
          </form>
        )}
      </Section>
    </Dialog>
  );
}
