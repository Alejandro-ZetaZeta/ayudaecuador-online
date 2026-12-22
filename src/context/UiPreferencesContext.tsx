import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePreference = 'paper' | 'sepia' | 'dark';
export type AccentPreference = 'sage' | 'slate' | 'ochre' | 'stone';
export type FontScalePreference = 'normal' | 'large' | 'xlarge';
export type ContrastPreference = 'standard' | 'high';
export type ReadingFontPreference = 'sans' | 'readable' | 'mono';
export type DensityPreference = 'comfortable' | 'compact';
export type MotionPreference = 'full' | 'reduced';

export interface UiPreferences {
  theme: ThemePreference;
  accent: AccentPreference;
  fontScale: FontScalePreference;
  contrast: ContrastPreference;
  readingFont: ReadingFontPreference;
  density: DensityPreference;
  motion: MotionPreference;
}

// Defaults strictly to controlled Warm Paper theme so OS dark/light settings never break contrast.
export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: 'paper',
  accent: 'sage',
  fontScale: 'normal',
  contrast: 'standard',
  readingFont: 'sans',
  density: 'comfortable',
  motion: 'full',
};

const STORAGE_KEY = 'ayudaec_ui_prefs_v2';
const THEME_META_COLOR: Record<ThemePreference, string> = {
  paper: '#f4f1ea',
  sepia: '#efe8d8',
  dark: '#141614',
};

function loadInitialPreferences(): UiPreferences {
  if (typeof window === 'undefined') return DEFAULT_UI_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiPreferences>;
      return {
        theme:
          parsed.theme === 'paper' || parsed.theme === 'sepia' || parsed.theme === 'dark'
            ? parsed.theme
            : DEFAULT_UI_PREFERENCES.theme,
        accent:
          parsed.accent === 'sage' ||
          parsed.accent === 'slate' ||
          parsed.accent === 'ochre' ||
          parsed.accent === 'stone'
            ? parsed.accent
            : DEFAULT_UI_PREFERENCES.accent,
        fontScale:
          parsed.fontScale === 'normal' ||
          parsed.fontScale === 'large' ||
          parsed.fontScale === 'xlarge'
            ? parsed.fontScale
            : DEFAULT_UI_PREFERENCES.fontScale,
        contrast:
          parsed.contrast === 'standard' || parsed.contrast === 'high'
            ? parsed.contrast
            : DEFAULT_UI_PREFERENCES.contrast,
        readingFont:
          parsed.readingFont === 'sans' ||
          parsed.readingFont === 'readable' ||
          parsed.readingFont === 'mono'
            ? parsed.readingFont
            : DEFAULT_UI_PREFERENCES.readingFont,
        density:
          parsed.density === 'comfortable' || parsed.density === 'compact'
            ? parsed.density
            : DEFAULT_UI_PREFERENCES.density,
        motion:
          parsed.motion === 'full' || parsed.motion === 'reduced'
            ? parsed.motion
            : DEFAULT_UI_PREFERENCES.motion,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_UI_PREFERENCES;
}

interface UiPreferencesContextValue {
  prefs: UiPreferences;
  resolvedTheme: 'light' | 'dark';
  updatePref: <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => void;
  toggleQuickTheme: () => void;
  resetPrefs: () => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(null);

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(loadInitialPreferences);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const resolvedTheme: 'light' | 'dark' = prefs.theme === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    const root = document.documentElement;
    // App strictly owns theme and color-scheme — immune to OS forced dark/light mismatch.
    root.dataset.theme = prefs.theme;
    root.classList.toggle('dark', prefs.theme === 'dark');
    root.style.colorScheme = prefs.theme === 'dark' ? 'dark' : 'light';
    root.dataset.accent = prefs.accent;
    root.dataset.fontScale = prefs.fontScale;
    root.dataset.contrast = prefs.contrast;
    root.dataset.readingFont = prefs.readingFont;
    root.dataset.density = prefs.density;
    root.dataset.motion = prefs.motion;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', THEME_META_COLOR[prefs.theme]);
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  const updatePref = useCallback(<K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  }, []);

  const toggleQuickTheme = useCallback(() => {
    setPrefs((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'paper' : prev.theme === 'paper' ? 'sepia' : 'dark',
    }));
  }, []);

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_UI_PREFERENCES);
  }, []);

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      prefs,
      resolvedTheme,
      updatePref,
      toggleQuickTheme,
      resetPrefs,
      drawerOpen,
      setDrawerOpen,
    }),
    [prefs, resolvedTheme, updatePref, toggleQuickTheme, resetPrefs, drawerOpen]
  );

  return (
    <UiPreferencesContext.Provider value={value}>
      {children}
    </UiPreferencesContext.Provider>
  );
}

export function useUiPreferences(): UiPreferencesContextValue {
  const ctx = useContext(UiPreferencesContext);
  if (!ctx) {
    throw new Error('useUiPreferences must be used within UiPreferencesProvider');
  }
  return ctx;
}
