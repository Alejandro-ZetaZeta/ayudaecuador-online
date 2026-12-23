import { useEffect, useState } from 'react';
import { RIGHTS, RIGHTS_SCOPES } from '../types/rightsRequests';
import { Actions, Button, Check, Dialog, Fields, Notice, Section, SelectField, TextAreaField, TextField } from './ui/admin';

interface LopdpPrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

interface PolicySummary {
  framework: string;
  dpo_contact: string;
  safeguards: string[];
  sla_days: number;
}

const EMPTY = { right_type: 'acceso', subject_scope: 'general', requester_name: '', requester_email: '', reference_uuid: '', details: '' };

export default function LopdpPrivacyModal({ open, onClose }: LopdpPrivacyModalProps) {
  const [policy, setPolicy] = useState<PolicySummary | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ folio: string; message: string } | null>(null);

  useEffect(() => {
    if (!open || policy) return;
    fetch('/api/public/lopdp/policy')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.framework) setPolicy(data);
      })
      .catch(() => {
        // Sin conexión se muestra el formulario igual; solo falta la lista de garantías.
      });
  }, [open, policy]);

  if (!open) return null;

  const field = (name: keyof typeof EMPTY) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/lopdp/arco-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, lopdp_consent_accepted: accepted }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.folio) {
        setError(data.error || 'No pudimos guardar tu solicitud. Intenta otra vez.');
        return;
      }
      setReceipt({ folio: data.folio, message: data.message });
      setForm(EMPTY);
      setAccepted(false);
    } catch {
      setError('No hay conexión. Tu solicitud no se envió. Intenta otra vez.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title="Privacidad de datos" width="46rem">
      {policy && (
        <Section title="Cómo cuidamos tus datos">
          <ul className="grid gap-2 list-disc pl-6">{policy.safeguards.map((item) => <li key={item}>{item}.</li>)}</ul>
          <p>También puedes escribir a <a className="pub-link break-all" href={`mailto:${policy.dpo_contact}`}>{policy.dpo_contact}</a>.</p>
        </Section>
      )}

      <p><a className="pub-link" href="#privacidad" onClick={onClose}>Leer la política de privacidad completa</a></p>

      <Section title="Pide ver, corregir o borrar tus datos" hint={`Es tu derecho según la ley de datos personales del Ecuador (LOPDP). Respondemos en un máximo de ${policy?.sla_days ?? 15} días.`}>
        {receipt ? (
          <Notice tone="success" title={`Tu código es ${receipt.folio}`} live="status"><p>{receipt.message} Guarda el código.</p></Notice>
        ) : (
          <form onSubmit={handleSubmit} className="adm-section">
            <Fields two>
              <SelectField label="Qué quieres pedir" {...field('right_type')}>
                {RIGHTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </SelectField>
              <SelectField label="Sobre qué datos" {...field('subject_scope')}>
                {RIGHTS_SCOPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </SelectField>
              <TextField label="Nombre completo" required minLength={3} maxLength={150} autoComplete="name" {...field('requester_name')} />
              <TextField label="Correo para responderte" type="email" required maxLength={190} autoComplete="email" {...field('requester_email')} />
              <div className="adm-wide"><TextAreaField label="Explica tu solicitud" hint="Qué datos son y qué quieres que hagamos." required minLength={10} maxLength={2000} {...field('details')} /></div>
              <div className="adm-wide"><TextField label="Código de tu pedido o reporte (opcional)" maxLength={40} {...field('reference_uuid')} /></div>
              <div className="adm-wide">
                <Check
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                  label="Los datos son míos o represento a su titular. Acepto que usen lo que escribo aquí solo para responder esta solicitud."
                />
              </div>
            </Fields>
            {error && <Notice tone="danger" title={error} live="alert" />}
            <Actions><Button type="submit" busy={submitting}>{submitting ? 'Enviando…' : 'Enviar solicitud'}</Button></Actions>
          </form>
        )}
      </Section>
    </Dialog>
  );
}
