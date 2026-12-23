import { useUiPreferences, type UiPreferences } from '../context/UiPreferencesContext';
import DataSaverToggle from './DataSaverToggle';
import { Actions, Button, Choices, Dialog } from './ui/admin';

type Group = { [K in keyof UiPreferences]: { key: K; label: string; options: { id: UiPreferences[K]; label: string }[] } }[keyof UiPreferences];

const GROUPS: Group[] = [
  { key: 'theme', label: 'Fondo', options: [{ id: 'paper', label: 'Claro' }, { id: 'sepia', label: 'Sepia' }, { id: 'dark', label: 'Oscuro' }] },
  { key: 'fontScale', label: 'Tamaño de letra', options: [{ id: 'normal', label: 'Normal' }, { id: 'large', label: 'Grande' }, { id: 'xlarge', label: 'Muy grande' }] },
  { key: 'contrast', label: 'Contraste', options: [{ id: 'standard', label: 'Normal' }, { id: 'high', label: 'Alto' }] },
  { key: 'readingFont', label: 'Letra', options: [{ id: 'sans', label: 'Normal' }, { id: 'readable', label: 'Más separada' }, { id: 'mono', label: 'Ancho fijo' }] },
  { key: 'density', label: 'Espacio entre filas', options: [{ id: 'comfortable', label: 'Amplio' }, { id: 'compact', label: 'Compacto' }] },
  { key: 'accent', label: 'Color de botones y enlaces', options: [{ id: 'sage', label: 'Azul' }, { id: 'slate', label: 'Pizarra' }, { id: 'ochre', label: 'Ocre' }, { id: 'stone', label: 'Gris' }] },
  { key: 'motion', label: 'Animaciones', options: [{ id: 'full', label: 'Normales' }, { id: 'reduced', label: 'Reducidas' }] },
];

export default function AccessibilityDrawer({ onOpenWidgetEditor }: { onOpenWidgetEditor?: () => void }) {
  const { prefs, updatePref, resetPrefs, drawerOpen, setDrawerOpen } = useUiPreferences();
  const close = () => setDrawerOpen(false);

  return (
    <Dialog open={drawerOpen} onClose={close} title="Pantalla y lectura" side footer={<><Button onClick={close}>Listo</Button><Button variant="quiet" onClick={resetPrefs}>Restablecer</Button></>}>
      <p className="pub-soft">Se guarda solo en este equipo.</p>
      {GROUPS.map((g) => (
        <div key={g.key} className="pub-field">
          <p className="pub-label" aria-hidden="true">{g.label}</p>
          <Choices
            label={g.label}
            options={g.options as { id: string; label: string }[]}
            value={prefs[g.key] as string}
            onChange={(id) => updatePref(g.key, id as never)}
          />
        </div>
      ))}
      <div className="pub-field">
        <p className="pub-label">Fotos y ahorro de datos</p>
        <div><DataSaverToggle /></div>
        <p className="pub-hint">Con poca señal, las fotos se cargan solo si las pides.</p>
      </div>
      {onOpenWidgetEditor && (
        <Actions>
          <button type="button" className="pub-link" onClick={() => { close(); onOpenWidgetEditor(); }}>Elegir los paneles del resumen</button>
        </Actions>
      )}
    </Dialog>
  );
}
