import { Check } from './admin';

/** Permiso para usar los datos. Es obligatoria y nunca viene marcada: la ley pide una acción clara de la persona. */
export default function ConsentCheck({ use, checked, onChange }: { use: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <Check
      required
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      label={<>
        Acepto que usen mis datos para {use}, según la{' '}
        <a href="#privacidad" target="_blank" rel="noreferrer">Política de privacidad<span className="pub-sr"> (se abre en otra pestaña)</span></a>.
      </>}
    />
  );
}
