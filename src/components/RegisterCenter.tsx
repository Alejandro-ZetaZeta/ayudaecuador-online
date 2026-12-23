import { lazy, Suspense, useRef, useState, type FormEvent } from 'react';
import { MapPin } from 'lucide-react';
import { isInEcuador, PROVINCE_START, readPastedPoint, type PickedPoint } from '../lib/pickPoint';
import { askPosition } from '../public/data';
import { ECUADOR_PROVINCES, NEED_CATEGORIES, type NeedCategory, type PreviewCenter } from '../types/sitedeck';
import ConsentCheck from './ui/ConsentCheck';
import { Button, Check, Fields, More, Notice, Section, Skeleton, SelectField, TextAreaField, TextField } from './ui/admin';

const PointPickerMap = lazy(() => import('./PointPickerMap'));

/** Lo que se puede llevar a un centro. */
const GOODS: NeedCategory[] = ['agua', 'alimentos', 'saneamiento', 'ropa', 'albergue', 'medicina', 'energia', 'veterinaria'];
const EMPTY = { name: '', entity_type: 'ong', ruc: '', representative: '', contact: '', province: '', canton: '', address: '', hours: '', evidence: '' };

const ECUADOR = { lat: -1.45, lng: -78.6, zoom: 6 };
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Cualquiera puede pedir que su centro salga en el mapa. No se publica hasta que el equipo lo aprueba. */
export default function RegisterCenter({ centers, onSent }: { centers: PreviewCenter[]; onSent: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [accepts, setAccepts] = useState<NeedCategory[]>([]);
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [pointError, setPointError] = useState('');
  const [point, setPoint] = useState<PickedPoint | null>(null);
  const [view, setView] = useState(ECUADOR);
  const [pasted, setPasted] = useState('');
  const [closer, setCloser] = useState(false);
  const mapField = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState('');
  // La misma solicitud reintentada no se registra dos veces
  const key = useRef(crypto.randomUUID());

  const bind = (field: keyof typeof EMPTY) => ({
    value: form[field],
    onChange: (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [field]: e.target.value })),
  });

  const pick = (next: PickedPoint) => {
    const inside = isInEcuador(next);
    setPoint(inside ? next : null);
    setPointError(inside ? '' : 'Ese punto está fuera de Ecuador.');
    setCloser(false);
  };
  const goTo = (next: PickedPoint) => {
    pick(next);
    if (isInEcuador(next)) setView({ ...next, zoom: 17 });
  };
  /** Lleva el mapa cerca, sin mover un punto que la persona ya marcó. */
  const showArea = (province: string, canton: string) => {
    if (point || !PROVINCE_START[province]) return;
    const near = canton && centers.find((c) => c.province === province && plain(c.canton) === plain(canton));
    const [lat, lng] = near ? [near.latitude, near.longitude] : PROVINCE_START[province];
    setView({ lat, lng, zoom: near ? 14 : 12 });
  };

  const locate = async () => {
    setLocating(true);
    setPointError('');
    try {
      goTo(await askPosition('Búscalo en el mapa y tócalo.'));
    } catch (err) {
      setPointError((err as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!point) {
      setPointError('Falta marcar en el mapa dónde está el centro.');
      mapField.current?.scrollIntoView({ block: 'center' });
    }
    if (!accepts.length) setError('Marca al menos una cosa que reciba el centro.');
    if (!point || !accepts.length) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/v1/governance/entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current },
        body: JSON.stringify({
          name: form.name, ruc_or_id: form.ruc, province: form.province, canton: form.canton, address_line: form.address, latitude: point.lat, longitude: point.lng,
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
      setPoint(null);
      setPasted('');
      setView(ECUADOR);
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
          <SelectField label="Provincia" required value={form.province} onChange={(e) => { bind('province').onChange(e); showArea(e.target.value, form.canton); }}>
            <option value="">Elige una</option>
            {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </SelectField>
          <TextField label="Cantón" required maxLength={80} {...bind('canton')} onBlur={() => showArea(form.province, form.canton)} />
          <div className="adm-wide"><TextField label="Dirección y referencia" required maxLength={180} {...bind('address')} /></div>
          <div className="adm-wide pub-field" ref={mapField}>
            <p className="pub-label">Dónde está en el mapa</p>
            <div><Button variant="quiet" icon={MapPin} busy={locating} onClick={() => void locate()}>{locating ? 'Buscando…' : 'Estoy en el centro: usar mi ubicación'}</Button></div>
            <p className="pub-hint">O toca el lugar en el mapa. Cada toque te acerca más.</p>
            <Suspense fallback={<Skeleton rows={4} />}>
              <PointPickerMap view={view} value={point} onPick={pick} onCloser={() => { setPointError(''); setCloser(true); }} />
            </Suspense>
            {pointError
              ? <p role="alert" className="pub-error">{pointError}</p>
              : <p role="status" className="font-bold">{point ? 'Listo, lugar marcado. Si no es exacto, arrastra el pin.' : closer ? 'Ya estás más cerca. Toca otra vez el lugar exacto.' : ''}</p>}
            <More summary="Tengo un enlace de Google Maps">
              <TextField label="Pégalo aquí" hint="Sirve el enlace largo, el que copias de la barra del navegador." value={pasted} onChange={(e) => {
                const text = e.target.value;
                setPasted(text);
                const found = readPastedPoint(text);
                if (found) goTo(found);
              }} error={pasted.trim() && !readPastedPoint(pasted) ? 'No pudimos leer el lugar en ese enlace. Márcalo en el mapa.' : undefined} />
            </More>
          </div>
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
