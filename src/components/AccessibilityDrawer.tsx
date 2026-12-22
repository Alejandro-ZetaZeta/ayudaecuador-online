import { useEffect } from 'react';
import {
  BookOpen,
  Contrast,
  ImageOff,
  LayoutGrid,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Type,
  X,
} from 'lucide-react';
import DataSaverToggle from './DataSaverToggle';
import {
  useUiPreferences,
  type AccentPreference,
  type ContrastPreference,
  type DensityPreference,
  type FontScalePreference,
  type MotionPreference,
  type ReadingFontPreference,
  type ThemePreference,
} from '../context/UiPreferencesContext';

const ACCENT_OPTIONS: Array<{ id: AccentPreference; label: string; swatch: string; soft: string }> = [
  { id: 'sage', label: 'Salvia', swatch: '#2f5d4f', soft: '#e3ece7' },
  { id: 'slate', label: 'Pizarra', swatch: '#3a5a78', soft: '#e4ebf2' },
  { id: 'ochre', label: 'Ocre cálido', swatch: '#8c5a2b', soft: '#f2e8dc' },
  { id: 'stone', label: 'Piedra', swatch: '#44403a', soft: '#e7e3db' },
];

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string; note: string; icon: typeof Sun }> = [
  { id: 'paper', label: 'Papel', note: 'Claro suave', icon: Sun },
  { id: 'sepia', label: 'Sepia', note: 'Lectura larga', icon: BookOpen },
  { id: 'dark', label: 'Carbón', note: 'Ahorra batería', icon: Moon },
];

const FONT_SCALE_OPTIONS: Array<{ id: FontScalePreference; label: string; sample: string }> = [
  { id: 'normal', label: 'Normal', sample: '100%' },
  { id: 'large', label: 'Grande', sample: '112%' },
  { id: 'xlarge', label: 'Extra', sample: '125%' },
];

const FONT_FAMILY_OPTIONS: Array<{ id: ReadingFontPreference; label: string; note: string }> = [
  { id: 'sans', label: 'Estándar', note: 'Plus Jakarta Sans' },
  { id: 'readable', label: 'Lectura fácil', note: 'Mayor espaciado' },
  { id: 'mono', label: 'Monoespaciada', note: 'Tablas y códigos' },
];

interface AccessibilityDrawerProps {
  onOpenWidgetEditor?: () => void;
}

export default function AccessibilityDrawer({ onOpenWidgetEditor }: AccessibilityDrawerProps) {
  const { prefs, updatePref, resetPrefs, drawerOpen, setDrawerOpen } = useUiPreferences();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ui-prefs-title"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-full max-w-md h-full bg-[var(--surface-panel)] border-l border-[var(--border-hairline)] shadow-2xl flex flex-col">
        <div className="px-6 py-5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 id="ui-prefs-title" className="text-base font-bold text-[var(--ink-primary)]">
              Pantalla, color y accesibilidad
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              El contraste lo controla la app (no se altera por el modo del PC). Se guarda localmente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Cerrar ajustes de pantalla"
            className="nb-btn p-2 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Paper / Sepia / Charcoal Dark Theme */}
          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              Superficie y fatiga visual
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = prefs.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePref('theme', opt.id)}
                    className={`px-3 py-2.5 rounded-lg border text-xs font-medium inline-flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                      active ? 'chip-soft-active' : 'chip-soft hover:bg-[var(--surface-panel)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span className="font-semibold">{opt.label}</span>
                    <span className="text-[11px] opacity-80">{opt.note}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Soft Filled Accent Color */}
          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <Palette className="w-3.5 h-3.5" aria-hidden="true" />
              Tono de acento suave (rellenos y botones)
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {ACCENT_OPTIONS.map((opt) => {
                const active = prefs.accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePref('accent', opt.id)}
                    className={`px-3 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active ? 'chip-soft-active' : 'chip-soft hover:bg-[var(--surface-panel)]'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                      style={{ backgroundColor: opt.soft, borderColor: opt.swatch }}
                      aria-hidden="true"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: opt.swatch }}
                      />
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Font size */}
          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              Tamaño de letra
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {FONT_SCALE_OPTIONS.map((opt) => {
                const active = prefs.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePref('fontScale', opt.id)}
                    className={`px-3 py-2.5 rounded-lg border text-xs font-medium flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                      active ? 'chip-soft-active' : 'chip-soft hover:bg-[var(--surface-panel)]'
                    }`}
                  >
                    <span className="font-semibold">{opt.label}</span>
                    <span className="text-[11px] opacity-80 tabular-nums">{opt.sample}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Contrast */}
          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <Contrast className="w-3.5 h-3.5" aria-hidden="true" />
              Contraste
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'standard', label: 'Estándar', note: 'Confort continuo' },
                  { id: 'high', label: 'Alto contraste', note: 'Bordes y texto nítido' },
                ] as Array<{ id: ContrastPreference; label: string; note: string }>
              ).map((opt) => {
                const active = prefs.contrast === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePref('contrast', opt.id)}
                    className={`px-3 py-2.5 rounded-lg border text-left text-xs cursor-pointer transition-colors ${
                      active ? 'chip-soft-active' : 'chip-soft hover:bg-[var(--surface-panel)]'
                    }`}
                  >
                    <span className="block font-semibold">{opt.label}</span>
                    <span className="block text-[11px] opacity-80">{opt.note}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Reading font */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-[var(--ink-primary)]">
              Tipo de lectura
            </legend>
            <div className="space-y-2">
              {FONT_FAMILY_OPTIONS.map((opt) => {
                const active = prefs.readingFont === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePref('readingFont', opt.id)}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      active ? 'chip-soft-active' : 'chip-soft hover:bg-[var(--surface-panel)]'
                    }`}
                  >
                    <span className="font-semibold">{opt.label}</span>
                    <span className="text-[11px] opacity-80">{opt.note}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <ImageOff className="w-3.5 h-3.5" aria-hidden="true" />
              Fotos y ahorro de datos
            </legend>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              En zonas con poca señal, las fotos federadas se cargan solo si las pides. También se respeta el ahorro de datos del navegador.
            </p>
            <DataSaverToggle />
          </fieldset>

          {/* Density & Motion */}
          <div className="grid grid-cols-2 gap-3">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[var(--ink-primary)]">
                Espaciado
              </legend>
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    { id: 'comfortable', label: 'Cómodo' },
                    { id: 'compact', label: 'Compacto' },
                  ] as Array<{ id: DensityPreference; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={prefs.density === opt.id}
                    onClick={() => updatePref('density', opt.id)}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      prefs.density === opt.id ? 'chip-soft-active' : 'chip-soft'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[var(--ink-primary)]">
                Movimiento
              </legend>
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    { id: 'full', label: 'Normal' },
                    { id: 'reduced', label: 'Reducido' },
                  ] as Array<{ id: MotionPreference; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={prefs.motion === opt.id}
                    onClick={() => updatePref('motion', opt.id)}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      prefs.motion === opt.id ? 'chip-soft-active' : 'chip-soft'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {onOpenWidgetEditor && (
            <div className="pt-4 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenWidgetEditor();
                }}
                className="nb-btn nb-btn-soft w-full px-4 py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                Organizar paneles y widgets en Inicio
              </button>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={resetPrefs}
            className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Restablecer
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer"
          >
            Listo
          </button>
        </div>
      </aside>
    </div>
  );
}
