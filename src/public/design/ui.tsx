import { useId, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Camera, CircleAlert, ImagePlus, Phone, TriangleAlert, X, type LucideIcon } from 'lucide-react';

type Variant = 'primary' | 'danger' | 'quiet' | 'inverse';
interface Look { variant?: Variant; wide?: boolean; compact?: boolean; icon?: LucideIcon }

function look({ variant = 'primary', wide, compact }: Look): string {
  return `pub-btn pub-btn--${variant}${wide ? ' pub-btn--wide' : ''}${compact ? ' pub-btn--compact' : ''}`;
}

/** `busy` conserva el foco: el botón sigue enfocable y el formulario ignora el segundo envío. */
export function Button({
  variant, wide, compact, icon: Icon, busy, children, ...rest
}: Look & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-disabled={busy || undefined} {...rest} className={look({ variant, wide, compact })}>
      {Icon && <Icon size={22} strokeWidth={2.25} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant, wide, compact, icon: Icon, children, ...rest
}: Look & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a {...rest} className={look({ variant, wide, compact })}>
      {Icon && <Icon size={22} strokeWidth={2.25} aria-hidden="true" />}
      {children}
    </a>
  );
}

export function Call911({ variant = 'danger', ...rest }: Look) {
  return <ButtonLink href="tel:911" icon={Phone} variant={variant} {...rest}>Llamar al 911</ButtonLink>;
}

/** Enlace a otro sitio; `about` completa el nombre para lectores de pantalla. */
export function OutLink({ href, about, children }: { href: string; about?: string; children: ReactNode }) {
  return (
    <a className="pub-link" href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="pub-sr">{about ? ` de ${about}` : ''} (se abre en otra pestaña)</span>
    </a>
  );
}

export function Notice({
  tone, title, icon: Icon, children, live,
}: {
  tone: 'danger' | 'alarm' | 'warn' | 'success' | 'info';
  title: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
  live?: 'alert' | 'status';
}) {
  return (
    <div className={`pub-notice pub-notice--${tone}`} role={live}>
      <div className="pub-notice__head">
        {Icon && <Icon size={24} strokeWidth={2.25} aria-hidden="true" />}
        <p className="pub-notice__title" style={{ color: 'inherit' }}>{title}</p>
      </div>
      {children}
    </div>
  );
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="pub-error" id={id}>
      <CircleAlert size={20} strokeWidth={2.25} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Consentimiento LOPDP: obligatorio, desmarcado por defecto y con enlace a la política. */
export function ConsentCheck({ use, checked, onChange, error }: {
  use: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="pub-field">
      <label className="pub-choice">
        <input
          type="checkbox"
          required
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        <span>
          Acepto que usen mis datos para {use}, según la{' '}
          <a href="#privacidad" target="_blank" rel="noreferrer">
            Política de privacidad<span className="pub-sr"> (se abre en otra pestaña)</span>
          </a>.
        </span>
      </label>
      <FieldError id={`${id}-e`}>{error}</FieldError>
    </div>
  );
}

interface ControlProps { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }

export function Field({
  label, hint, error, big, children,
}: {
  label: string;
  hint?: string;
  error?: string;
  /** La etiqueta es la pregunta del paso. */
  big?: boolean;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ');
  return (
    <div className="pub-field">
      <label htmlFor={id} className={big ? 'pub-legend' : 'pub-label'}>{label}</label>
      {hint && <p className="pub-hint" id={`${id}-h`}>{hint}</p>}
      {children({ id, 'aria-describedby': described || undefined, 'aria-invalid': error ? true : undefined })}
      <FieldError id={`${id}-e`}>{error}</FieldError>
    </div>
  );
}

export function ChoiceGroup({
  legend, name, options, value, onChange, error,
}: {
  legend: string;
  name: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset className="pub-field" aria-describedby={error ? `${id}-e` : undefined}>
      <legend className="pub-legend">{legend}</legend>
      <div className="pub-choices">
        {options.map((o) => (
          <label className="pub-choice" key={o.id}>
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
              aria-invalid={error ? true : undefined}
            />
            {o.label}
          </label>
        ))}
      </div>
      <FieldError id={`${id}-e`}>{error}</FieldError>
    </fieldset>
  );
}

const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function PhotoPicker({
  legend, hint, photos, max, busy, onAdd, onRemove, error,
}: {
  legend: string;
  hint: string;
  photos: string[];
  max: number;
  busy: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
  error?: string;
}) {
  const id = useId();
  const pick = (camera: boolean) => {
    if (busy) return;
    const input = document.getElementById(`${id}-${camera ? 'cam' : 'file'}`) as HTMLInputElement;
    input.value = '';
    input.click();
  };
  const input = (kind: 'cam' | 'file') => (
    <input
      id={`${id}-${kind}`}
      type="file"
      accept="image/*"
      hidden
      multiple={kind === 'file'}
      capture={kind === 'cam' ? 'environment' : undefined}
      onChange={(e) => onAdd([...(e.target.files ?? [])])}
    />
  );
  return (
    <fieldset className="pub-field" aria-describedby={`${id}-h${error ? ` ${id}-e` : ''}`}>
      <legend className="pub-legend">{legend}</legend>
      <p className="pub-hint" id={`${id}-h`}>{hint}</p>
      {photos.length > 0 && (
        <ul className="pub-photos">
          {photos.map((src, i) => (
            <li className="pub-photo" key={src.slice(-60) + i}>
              <img src={src} alt={`Foto ${i + 1}`} />
              <button type="button" className="pub-link" onClick={() => onRemove(i)}>
                <X size={18} aria-hidden="true" /> Quitar<span className="pub-sr"> foto {i + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {input('cam')}
      {input('file')}
      {photos.length < max && (
        <div className="pub-pair">
          {isPhone() && (
            <Button variant="quiet" icon={Camera} busy={busy} onClick={() => pick(true)} data-photo-button>Tomar foto</Button>
          )}
          <Button variant="quiet" icon={ImagePlus} busy={busy} onClick={() => pick(false)} data-photo-button>
            {busy ? 'Preparando…' : isPhone() ? 'Elegir de la galería' : 'Elegir fotos'}
          </Button>
        </div>
      )}
      <div aria-live="polite">
        <FieldError id={`${id}-e`}>{error}</FieldError>
      </div>
    </fieldset>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status">
      <span className="pub-sr">Cargando…</span>
      {Array.from({ length: rows }, (_, i) => <div className="pub-skel" key={i} aria-hidden="true"><i /><i /></div>)}
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Notice tone="warn" icon={TriangleAlert} title={`No pudimos cargar ${what}`} live="status">
      <p>Revisa tu conexión e inténtalo otra vez.</p>
      <div><Button variant="quiet" onClick={onRetry}>Volver a intentar</Button></div>
    </Notice>
  );
}
