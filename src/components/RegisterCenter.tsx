import { useRef, useState, type FormEvent } from 'react';
import { MapPin } from 'lucide-react';
import { askPosition } from '../public/data';
import { ECUADOR_PROVINCES, NEED_CATEGORIES, type NeedCategory } from '../types/sitedeck';
import ConsentCheck from './ui/ConsentCheck';
import { Button, Check, Fields, Notice, Section, SelectField, TextAreaField, TextField } from './ui/admin';

/** Lo que se puede llevar a un centro. */
const GOODS: NeedCategory[] = ['agua', 'alimentos', 'saneamiento', 'ropa', 'albergue', 'medicina', 'energia', 'veterinaria'];
const EMPTY = { name: '', entity_type: 'ong', ruc: '', representative: '', contact: '', province: '', canton: '', address: '', hours: '', point: '', evidence: '' };

/** Acepta lo que copia Google Maps: "-2.8924, -78.7782". */
export function readPoint(text: string): { latitude: number; longitude: number } | null {
  const [, lat, lng] = /^\s*\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?\s*$/.exec(text) ?? [];
  const point = { latitude: Number(lat), longitude: Number(lng) };
  return point.latitude > -5.2 && point.latitude < 1.8 && point.longitude > -92.3 && point.longitude < -75 ? point : null;
}

/** Cualquiera puede pedir que su centro salga en el mapa. No se publica hasta que el equipo lo aprueba. */
export default function RegisterCenter({ onSent }: { onSent: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [accepts, setAccepts] = useState<NeedCategory[]>([]);
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [pointError, setPointError] = useState('');
  const [code, setCode] = useState('');
  // La misma solicitud reintentada no se registra dos veces
  const key = useRef(crypto.randomUUID());

  const bind = (field: keyof typeof EMPTY) => ({
    value: form[field],
    onChange: (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [field]: e.target.value })),
  });

  const locate = async () => {
    setLocating(true);
    setPointError('');
    try {
      const { lat, lng } = await askPosition('Copia el punto desde Google Maps.');
      setForm((prev) => ({ ...prev, point: `${lat.toFixed(6)}, ${lng.toFixed(6)}` }));
    } catch (err) {
      setPointError((err as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const point = readPoint(form.point);
    setPointError(point ? '' : 'Escribe dos números, como -2.8924, -78.7782. El punto tiene que estar en Ecuador.');
    if (!accepts.length) setError('Marca al menos una cosa que reciba el centro.');
    if (!point || !accepts.length) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/v1/governance/entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({
          name: form.name, ruc_or_id: form.ruc, province: form.province, canton: form.canton, address_line: form.address, ...point,
          representative_name: form.representative, private_contact: form.contact, lopdp_consent_accepted: consent,
          center: { entity_type: form.entity_type, operating_hours: form.hours, accepted_types: accepts, evidence_note: form.evidence },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'No pudimos enviar la solicitud. Vuelve a intentarlo.');
        return;
      }
      setCode(data.entity.code);
      setForm(EMPTY);
      setAccepts([]);
      setConsent(false);
      key.current = crypto.randomUUID();
      onSent();
    } catch {
      setError('No hay conexión. Tus datos siguen aquí: vuelve a intentarlo.');
    } finally {
      setSending(false);
    }
  };

  if (code) {
    return (
      <Section>
        <Notice tone="success" title="Recibimos la solicitud" live="status">
          <p>Tu código es <strong>{code}</strong>. Una persona del equipo la revisará y puede llamarte. El centro sale en el mapa cuando la apruebe.</p>
        </Notice>
        <div><Button variant="quiet" onClick={() => setCode('')}>Registrar otro centro</Button></div>
      </Section>
    );
  }

  return (
    <Section title="Registrar un centro" hint="Para que tu centro de acopio salga en el mapa. Antes lo revisa una persona del equipo.">
      <form onSubmit={(e) => void submit(e)}>
        <Fields two>
          <div className="adm-wide"><TextField label="Nombre del centro" required minLength={3} maxLength={140} {...bind('name')} /></div>
          <SelectField label="Quién lo organiza" {...bind('entity_type')}>
            <option value="ong">ONG o fundación</option>
            <option value="municipio">Municipio</option>
            <option value="iglesia">Iglesia o parroquia</option>
            <option value="universidad">Universidad</option>
            <option value="colectivo_ciudadano">Grupo ciudadano</option>
            <option value="empresa_privada">Empresa</option>
          </SelectField>
          <TextField label="Horario" placeholder="Lunes a viernes, de 8:00 a 17:00" maxLength={120} {...bind('hours')} />
          <SelectField label="Provincia" required {...bind('province')}>
            <option value="">Elige una</option>
            {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </SelectField>
          <TextField label="Cantón" required maxLength={80} {...bind('canton')} />
          <div className="adm-wide"><TextField label="Dirección y referencia" required maxLength={180} {...bind('address')} /></div>
          <TextField label="Punto en el mapa" required error={pointError || undefined} hint="En Google Maps, mantén presionado el lugar y copia los dos números." placeholder="-2.8924, -78.7782" {...bind('point')} />
          <div className="self-end"><Button variant="quiet" icon={MapPin} busy={locating} onClick={() => void locate()}>{locating ? 'Buscando…' : 'Estoy ahí: usar mi ubicación'}</Button></div>
          <fieldset className="adm-wide pub-field">
            <legend className="pub-label">Qué recibe</legend>
            {NEED_CATEGORIES.filter((c) => GOODS.includes(c.id)).map((c) => (
              <Check key={c.id} label={c.label} checked={accepts.includes(c.id)} onChange={(e) => {
                const on = e.target.checked;
                setAccepts((prev) => (on ? [...prev, c.id] : prev.filter((id) => id !== c.id)));
              }} />
            ))}
          </fieldset>
          <TextField label="Persona responsable" required minLength={3} maxLength={120} {...bind('representative')} />
          <TextField label="Teléfono o correo" hint="Privado: solo lo ve coordinación, para comprobar los datos." required minLength={5} maxLength={140} {...bind('contact')} />
          <TextField label="RUC o cédula" hint="Privado: no se publica. El equipo solo ve los últimos números." inputMode="numeric" required minLength={8} maxLength={20} {...bind('ruc')} />
          <div className="adm-wide"><TextAreaField label="Qué lo respalda (opcional)" hint="Por ejemplo: carta del municipio, página web o redes del centro." maxLength={1000} {...bind('evidence')} /></div>
          <div className="adm-wide"><ConsentCheck use="comprobar el centro y contactar a su responsable" checked={consent} onChange={setConsent} /></div>
          {error && <div className="adm-wide"><Notice tone="danger" title={error} live="alert" /></div>}
          <div className="adm-wide"><Button type="submit" busy={sending}>{sending ? 'Enviando…' : 'Enviar solicitud'}</Button></div>
        </Fields>
      </form>
    </Section>
  );
}
