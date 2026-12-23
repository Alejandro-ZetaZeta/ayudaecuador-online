import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Check, ChevronDown, LocateFixed, Phone, TriangleAlert } from 'lucide-react';
import { MAX_PHOTOS, QUICK_TOPICS, type QuickReportKind } from '../../types/quickReports';
import { ECUADOR_PROVINCES } from '../../types/sitedeck';
import { useOnlineStatus } from '../../components/PWAInstallButton';
import { askPosition, inEcuador, useReviewed, type Coords } from '../data';
import {
  Button, ButtonLink, Call911, ChoiceGroup, Field, FieldError, LoadError, Notice, PhotoPicker, Skeleton,
} from '../design/ui';
import { ItemList } from '../ItemList';
import { newKey, ReportDeliveryError, sendReport, shrinkPhoto } from '../submit';
import { reportOutbox } from '../reportOutbox';
import { ReportEntry } from '../ReportOutboxStatus';
import type { ReportPayload } from '../reportOutboxTypes';
import LegalLine from '../LegalLine';

const COPY = {
  ayuda: {
    title: 'Necesito ayuda',
    topic: '¿Qué necesitas?',
    where: '¿Dónde estás?',
    photosHint: 'Si puedes, muestra la situación. Hasta 3 fotos.',
    details: 'Cuéntanos más (opcional)',
    detailsHint: 'Cuántas personas son. Si hay niños, adultos mayores o alguien enfermo.',
    phone: 'Tu teléfono',
    phoneHint: 'Para que el equipo pueda comunicarse contigo.',
    privacy: 'Tus datos y fotos son privados. Solo los ve el equipo de coordinación.',
    submit: 'Pedir ayuda',
    done: 'Guardamos tu pedido',
  },
  reporte: {
    title: 'Reportar',
    topic: '¿Qué está pasando?',
    where: '¿Dónde es?',
    photosHint: 'Toma fotos solo si estás en un lugar seguro. Hasta 3 fotos.',
    details: 'Cuenta qué pasa',
    detailsHint: 'Escribe algo aquí o sube una foto.',
    phone: 'Tu teléfono (opcional)',
    phoneHint: 'Solo por si el equipo necesita preguntarte algo.',
    privacy: 'Tu teléfono, tus fotos y tu ubicación exacta son privados. Si el equipo confirma el reporte, puede publicar qué pasa y en qué lugar.',
    submit: 'Enviar reporte',
    done: 'Guardamos tu reporte',
  },
} satisfies Record<QuickReportKind, Record<string, string>>;

interface Draft { topic: string; province: string; place: string; details: string; phone: string; at: Coords | null }
type ErrorKey = 'topic' | 'province' | 'place' | 'details' | 'phone';
type Errors = Partial<Record<ErrorKey, string>>;
const EMPTY: Draft = { topic: '', province: '', place: '', details: '', phone: '', at: null };

/** Android puede cerrar la pestaña al abrir la cámara: el texto se guarda mientras dure la pestaña. */
const draftKey = (kind: QuickReportKind) => `ayudaec_borrador_${kind}`;
function loadDraft(kind: QuickReportKind): Draft {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(draftKey(kind)) ?? '{}') };
  } catch {
    return EMPTY;
  }
}
function saveDraft(kind: QuickReportKind, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(draftKey(kind), JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey(kind));
  } catch {
    /* sin almacenamiento, el formulario funciona igual */
  }
}

function check(kind: QuickReportKind, d: Draft, photos: number): Errors {
  const errors: Errors = {};
  if (!d.topic) errors.topic = 'Elige una opción.';
  if (!d.at) {
    if (!d.province) errors.province = 'Elige la provincia, o usa tu ubicación.';
    if (d.place.trim().length < 3) errors.place = 'Escribe el barrio, la calle o un lugar conocido.';
  }
  if (kind === 'reporte' && !d.details.trim() && !photos) errors.details = 'Escribe qué pasa o sube una foto.';
  const digits = d.phone.replace(/\D/g, '').length;
  if (kind === 'ayuda' && !d.phone.trim()) errors.phone = 'Escribe un teléfono para poder comunicarnos.';
  else if (d.phone.trim() && (digits < 7 || digits > 13)) errors.phone = 'Revisa el número: le faltan o le sobran dígitos.';
  return errors;
}

function Shelters() {
  const { data, failed, retry } = useReviewed();
  if (failed) return <LoadError what="los albergues" onRetry={retry} />;
  if (!data) return <Skeleton rows={1} />;
  if (!data.albergues.length) return <p>No tenemos albergues confirmados para mostrarte. Envía tu pedido igual.</p>;
  return (
    <div className="pub-stack">
      <h2 className="pub-label">Albergues que conocemos</h2>
      <p className="pub-hint">No sabemos si todavía hay espacio. Envía tu pedido también.</p>
      <ItemList items={data.albergues} page={5} />
    </div>
  );
}

function Done({ kind, id, noPhotos }: { kind: QuickReportKind; id: string; noPhotos: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="pub-stack pub-stack--loose pub-prose">
      <h1 className="pub-h1" tabIndex={-1} ref={heading}>{COPY[kind].done}</h1>
      <Notice tone="success" icon={Check} title="Tu código">
        <p className="pub-code">{id}</p>
        <p>Anótalo o toma una captura de pantalla.</p>
      </Notice>
      {noPhotos && (
        <Notice tone="warn" title="Las fotos no se guardaron">
          <p>Estamos recibiendo demasiadas. Lo que escribiste sí llegó.</p>
        </Notice>
      )}
      <div className="pub-stack">
        <h2 className="pub-h2">Qué pasa ahora</h2>
        <p>Una persona del equipo tiene que leerlo. No sabemos cuánto va a tardar.</p>
        <p><strong>Esto no avisa al ECU 911.</strong> Si hay peligro, llama ahora.</p>
      </div>
      <div className="pub-pair">
        <Call911 />
        <ButtonLink variant="quiet" href="#">Volver al inicio</ButtonLink>
      </div>
    </div>
  );
}

function SavedForLater({ itemKey }: { itemKey: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { items, storageError } = useSyncExternalStore(reportOutbox.subscribe, reportOutbox.getSnapshot);
  const item = items.find((entry) => entry.key === itemKey);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="pub-stack pub-stack--loose pub-prose">
      <h1 className="pub-h1" tabIndex={-1} ref={heading}>Estado de tu envío</h1>
      {item ? <ReportEntry item={item} /> : <p>{storageError ? 'No pudimos consultar su estado actual.' : 'Este envío ya no está guardado en este dispositivo.'}</p>}
      <p><strong>Esto no avisa al ECU 911.</strong> Si hay peligro, llama ahora.</p>
      <div className="pub-pair">
        <Call911 />
        <ButtonLink variant="quiet" href="#">Volver al inicio</ButtonLink>
      </div>
    </div>
  );
}

export default function ReportForm({ kind }: { kind: QuickReportKind }) {
  const copy = COPY[kind];
  const online = useOnlineStatus();
  const [draft, setDraft] = useState(() => loadDraft(kind));
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string>();
  const [errors, setErrors] = useState<Errors>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [deferredConsent, setDeferredConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queued, setQueued] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; noPhotos: boolean } | null>(null);
  const attempt = useRef({ body: '', key: '' });
  const busy = useRef(false);
  const completed = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    completed.current = false;
    return () => { completed.current = true; };
  }, []);

  const set = (patch: Partial<Draft>) => {
    if (busy.current || completed.current) return;
    const next = { ...draft, ...patch };
    setDraft(next);
    saveDraft(kind, next);
    setUncertain(false);
    setDeferredConsent(false);
    setConsentError(false);
    // Un error ya mostrado se corrige en cuanto el dato queda bien.
    if (Object.keys(errors).length) {
      const now = check(kind, next, photos.length);
      setErrors((old) => Object.fromEntries(Object.entries(old).filter(([k]) => now[k as ErrorKey])) as Errors);
    }
  };
  // La ubicación llega más tarde: se aplica sobre el borrador de ese momento.
  const setRef = useRef(set);
  setRef.current = set;

  const locate = async () => {
    if (locating || busy.current || completed.current) return;
    setLocating(true);
    setGeoError(undefined);
    try {
      const at = await askPosition('Elige la provincia y escribe el lugar.');
      if (!inEcuador(at)) throw new Error('Tu ubicación aparece fuera de Ecuador. Elige la provincia y escribe el lugar.');
      setRef.current({ at });
    } catch (err) {
      setGeoError((err as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const addPhotos = async (files: File[]) => {
    if (!files.length || busy.current || completed.current || photoBusy) return;
    setUncertain(false);
    setDeferredConsent(false);
    setConsentError(false);
    setPhotoBusy(true);
    setPhotoError(undefined);
    const room = MAX_PHOTOS - photos.length;
    const added: string[] = [];
    const failed: string[] = [];
    for (const file of files.slice(0, room)) {
      try {
        added.push(await shrinkPhoto(file));
      } catch {
        failed.push(file.name);
      }
    }
    setPhotos((old) => [...old, ...added]);
    if (added.length) setErrors(({ details: _, ...rest }) => rest);
    if (failed.length) {
      const heic = failed.some((n) => /\.hei[cf]$/i.test(n));
      setPhotoError(
        `No pudimos abrir ${failed.join(', ')}. ${heic ? 'Es un formato de iPhone que este navegador no lee. ' : ''}Abre la foto, haz una captura de pantalla y sube la captura.`
      );
    } else if (files.length > room) {
      setPhotoError(`Solo caben ${MAX_PHOTOS} fotos. No agregamos las demás.`);
    }
    setPhotoBusy(false);
  };

  const prepare = (): ReportPayload | null => {
    const found = check(kind, draft, photos.length);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => {
        const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        bad?.focus({ preventScroll: true });
        bad?.closest('.pub-field')?.scrollIntoView({ block: 'center' });
      });
      return null;
    }
    const { at, ...text } = draft;
    const report = {
      kind, ...text, province: at ? '' : text.province, photos, ...(at && { latitude: at.lat, longitude: at.lng }),
    };
    // Reintentar lo mismo usa la misma clave (no se duplica); si la persona corrigió algo, es un envío nuevo.
    const body = JSON.stringify(report);
    if (attempt.current.body !== body) attempt.current = { body, key: newKey() };
    return { ...report, lopdp_consent_accepted: true, idempotency_key: attempt.current.key };
  };

  const clear = () => {
    try {
      if (sessionStorage.getItem(draftKey(kind)) === JSON.stringify(draft)) saveDraft(kind, null);
    } catch {
      /* el almacenamiento puede dejar de estar disponible durante el envío */
    }
    attempt.current = { body: '', key: '' };
    if (completed.current) return;
    completed.current = true;
    setDraft({ ...EMPTY });
    setPhotos([]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || completed.current || photoBusy) return;
    const payload = prepare();
    if (!payload) return;
    if (!online) {
      setFailure('Sin conexión. Puedes guardar el envío abajo, si quieres enviarlo al volver la señal.');
      return;
    }
    busy.current = true;
    setFailure(null);
    setProgress(0);
    try {
      const sent = await sendReport(payload, setProgress);
      clear();
      setDone({ id: sent.id, noPhotos: photos.length > 0 && sent.photos_saved === 0 });
    } catch (err) {
      setFailure((err as Error).message);
      setUncertain(err instanceof ReportDeliveryError);
      setDeferredConsent(false);
    } finally {
      busy.current = false;
      setProgress(null);
    }
  };

  const saveForLater = async () => {
    if (busy.current || completed.current || photoBusy) return;
    const payload = prepare();
    if (!payload) return;
    if (!deferredConsent) {
      setConsentError(true);
      form.current?.querySelector<HTMLInputElement>('[name="deferred-consent"]')?.focus();
      return;
    }
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await reportOutbox.enqueue(payload);
      clear();
      setQueued(payload.idempotency_key);
    } catch {
      setFailure('No pudimos guardar el envío en este dispositivo. Libera espacio o intenta enviarlo con conexión.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (done) return <Done kind={kind} {...done} />;
  if (queued) return <SavedForLater itemKey={queued} />;

  return (
    <form className="pub-form" ref={form} onSubmit={submit} noValidate>
      <h1 className="pub-h1 pub-form__head" tabIndex={-1}>{copy.title}</h1>

      <div className="pub-form__aside">
        {kind === 'ayuda' ? (
          <Notice tone="danger" icon={TriangleAlert} title="¿Hay peligro ahora? Llama al 911">
            <p>Este formulario no avisa al ECU 911. Lo lee una persona del equipo y puede tardar.</p>
            <Call911 wide />
          </Notice>
        ) : (
          <Notice tone="info" title="¿Alguien está en peligro? Llama al 911">
            <p>Este formulario no avisa al ECU 911. El equipo lo revisa antes de publicar algo.</p>
          </Notice>
        )}
      </div>

      <div className="pub-form__steps">
        <div className="pub-stack">
          <ChoiceGroup
            legend={copy.topic}
            name="topic"
            options={QUICK_TOPICS[kind]}
            value={draft.topic}
            onChange={(topic) => set({ topic })}
            error={errors.topic}
          />
          {draft.topic === 'rescate' && (
            <Notice tone="alarm" icon={Phone} title="Para un rescate, llama primero al 911" live="alert">
              <p>Nosotros no enviamos rescatistas. Llama y después, si quieres, termina este pedido.</p>
              <Call911 variant="inverse" wide />
            </Notice>
          )}
          {draft.topic === 'albergue' && <Shelters />}
        </div>

        <fieldset className="pub-stack">
          <legend className="pub-legend">{copy.where}</legend>
          {draft.at ? (
            <Notice tone="success" icon={Check} title="Tenemos tu ubicación" live="status">
              {draft.at.accuracy > 500 && <p>Es aproximada. Escribe abajo una referencia para encontrarte mejor.</p>}
              <div><Button variant="quiet" onClick={() => set({ at: null })}>Quitar y escribir el lugar</Button></div>
            </Notice>
          ) : (
            <>
              <Button variant="quiet" wide icon={LocateFixed} busy={locating} onClick={locate}>
                {locating ? 'Buscando tu ubicación…' : 'Usar mi ubicación'}
              </Button>
              <div role="alert"><FieldError id="form-geo">{geoError}</FieldError></div>
              <Field label="Provincia" error={errors.province}>
                {(props) => (
                  <div className="pub-select">
                    <select {...props} className="pub-input" value={draft.province} onChange={(e) => set({ province: e.target.value })}>
                      <option value="">Elige una</option>
                      {ECUADOR_PROVINCES.map((p) => <option key={p}>{p}</option>)}
                    </select>
                    <ChevronDown size={24} aria-hidden="true" />
                  </div>
                )}
              </Field>
            </>
          )}
          <Field
            label={draft.at ? 'Una referencia (opcional)' : 'Lugar'}
            hint="Ciudad, barrio, calle o un lugar conocido cerca."
            error={errors.place}
          >
            {(props) => (
              <input {...props} className="pub-input" maxLength={220} value={draft.place} onChange={(e) => set({ place: e.target.value })} />
            )}
          </Field>
        </fieldset>

        <PhotoPicker
          legend="Fotos (opcional)"
          hint={copy.photosHint}
          photos={photos}
          max={MAX_PHOTOS}
          busy={photoBusy}
          onAdd={addPhotos}
          onRemove={(i) => {
            if (busy.current) return;
            setPhotos((old) => old.filter((_, n) => n !== i));
            setUncertain(false);
            setDeferredConsent(false);
            setPhotoError(undefined);
            requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[data-photo-button]')?.focus());
          }}
          error={photoError}
        />

        <Field big label={copy.details} hint={copy.detailsHint} error={errors.details}>
          {(props) => (
            <textarea {...props} className="pub-input" rows={4} maxLength={1000} value={draft.details} onChange={(e) => set({ details: e.target.value })} />
          )}
        </Field>

        <Field big label={copy.phone} hint={copy.phoneHint} error={errors.phone}>
          {(props) => (
            <input
              {...props}
              className="pub-input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={30}
              value={draft.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          )}
        </Field>

        <div className="pub-stack">
          <p className="pub-hint">{copy.privacy}</p>
          <LegalLine sending="Al enviar, aceptas que el equipo use estos datos para atenderte y contactarte." />
          {failure && (
            <Notice tone="danger" icon={TriangleAlert} title={failure} live="alert">
              <p>Tus datos siguen en este formulario.</p>
            </Notice>
          )}
          {online && (
            <Button type="submit" wide busy={progress !== null || photoBusy || saving}>
              {progress !== null
                ? progress < 100 && photos.length ? `Enviando… ${progress} %` : 'Enviando…'
                : failure ? 'Intentar otra vez' : copy.submit}
            </Button>
          )}
          {(!online || uncertain) && (
            <div className="pub-stack pub-deferred-consent">
              <h2 className="pub-h2">Guardar para enviar después</h2>
              {uncertain && <p>No pudimos confirmar si llegó. Si lo guardas, volveremos a intentar el mismo envío para evitar duplicados.</p>}
              <p id="deferred-help">Deja el sitio abierto o vuelve a abrirlo con internet en las próximas 24 horas. Puedes cancelar en «Mis envíos». Esto no avisa al ECU 911.</p>
              <label className="pub-deferred-consent__label">
                <input
                  type="checkbox"
                  name="deferred-consent"
                  checked={deferredConsent}
                  aria-describedby={`deferred-help${consentError ? ' deferred-error' : ''}`}
                  aria-invalid={consentError || undefined}
                  disabled={saving || progress !== null}
                  onChange={(e) => { setDeferredConsent(e.target.checked); setConsentError(false); }}
                />
                Autorizo que se guarden mis datos y fotos en este dispositivo y se envíen al recuperar la conexión.
              </label>
              <FieldError id="deferred-error">{consentError ? 'Marca la casilla si quieres guardar y enviar después.' : undefined}</FieldError>
              <Button variant={online ? 'quiet' : 'primary'} wide busy={saving || photoBusy || progress !== null} onClick={saveForLater}>
                {saving ? 'Guardando en este dispositivo…' : 'Guardar y enviar al volver la señal'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
