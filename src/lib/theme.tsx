import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import {
  applyPaletteCssVariables,
  DEFAULT_DARK_SLOTS,
  DEFAULT_LIGHT_SLOTS,
  derivePaletteFromMain,
  getReadableForeground,
  isLightHex,
  loadSavedCustomPalettes,
  loadStoredPaletteState,
  normalizeHex,
  PRESET_PALETTES,
  saveCustomPalettesList,
  saveStoredPaletteState,
  type PaletteHarmonyMode,
  type PaletteSlotKey,
  type PaletteSlots,
  type StoredPaletteState,
  type StudioPalette,
} from './palette';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  paletteState: StoredPaletteState;
  activeSlots: PaletteSlots;
  savedPalettes: StudioPalette[];
  allPalettes: StudioPalette[];
  selectPalette: (palette: StudioPalette) => void;
  updatePaletteSlot: (slot: PaletteSlotKey, hex: string, autoMatchContrast?: boolean) => void;
  applyHarmonyFromMain: (
    surfaceTone: 'light' | 'dark',
    harmony: PaletteHarmonyMode,
  ) => void;
  saveCustomPalette: (name: string) => StudioPalette;
  deleteCustomPalette: (id: string) => void;
  resetPalette: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem('koma_theme');
    if (stored === 'light' || stored === 'dark') return stored;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // fallback
  }
  return 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme);
  const [paletteState, setPaletteState] = useState<StoredPaletteState>(loadStoredPaletteState);
  const [savedPalettes, setSavedPalettes] = useState<StudioPalette[]>(loadSavedCustomPalettes);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('koma_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    applyPaletteCssVariables(paletteState.slots, paletteState.customEnabled, theme);
    saveStoredPaletteState(paletteState);
  }, [paletteState, theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const selectPalette = useCallback((palette: StudioPalette) => {
    if (palette.isDefault) {
      setPaletteState((prev) => ({
        ...prev,
        activePaletteId: palette.id,
        customEnabled: false,
      }));
      return;
    }
    const nextTheme: ThemeMode = isLightHex(palette.slots.canvas) ? 'light' : 'dark';
    setThemeState(nextTheme);
    setPaletteState({
      activePaletteId: palette.id,
      customEnabled: true,
      slots: { ...palette.slots },
    });
  }, []);

  const updatePaletteSlot = useCallback(
    (slot: PaletteSlotKey, rawHex: string, autoMatchContrast = true) => {
      const hex = normalizeHex(rawHex);
      setPaletteState((prev) => {
        const baseSlots = prev.customEnabled
          ? prev.slots
          : theme === 'dark'
            ? DEFAULT_DARK_SLOTS
            : DEFAULT_LIGHT_SLOTS;
        const nextSlots: PaletteSlots = {
          ...baseSlots,
          [slot]: hex,
        };
        if (autoMatchContrast && (slot === 'canvas' || slot === 'surface')) {
          nextSlots.text = getReadableForeground(nextSlots.canvas).hex;
        }
        if (slot === 'canvas') {
          setThemeState(isLightHex(hex) ? 'light' : 'dark');
        }
        return {
          activePaletteId: 'custom-unsaved',
          customEnabled: true,
          slots: nextSlots,
        };
      });
    },
    [theme],
  );

  const applyHarmonyFromMain = useCallback(
    (surfaceTone: 'light' | 'dark', harmony: PaletteHarmonyMode) => {
      setThemeState(surfaceTone);
      setPaletteState((prev) => {
        const currentMain = prev.customEnabled
          ? prev.slots.main
          : surfaceTone === 'dark'
            ? DEFAULT_DARK_SLOTS.main
            : DEFAULT_LIGHT_SLOTS.main;
        const derived = derivePaletteFromMain(currentMain, surfaceTone, harmony);
        return {
          activePaletteId: 'custom-unsaved',
          customEnabled: true,
          slots: derived,
        };
      });
    },
    [],
  );

  const saveCustomPalette = useCallback(
    (name: string): StudioPalette => {
      const cleanName = name.trim().slice(0, 36) || 'Custom Palette';
      const newPalette: StudioPalette = {
        id: `custom_${Date.now()}`,
        name: cleanName,
        isCustom: true,
        slots: { ...paletteState.slots },
      };
      const nextList = [newPalette, ...savedPalettes].slice(0, 16);
      setSavedPalettes(nextList);
      saveCustomPalettesList(nextList);
      setPaletteState((prev) => ({
        ...prev,
        activePaletteId: newPalette.id,
        customEnabled: true,
      }));
      return newPalette;
    },
    [paletteState.slots, savedPalettes],
  );

  const deleteCustomPalette = useCallback(
    (id: string) => {
      const nextList = savedPalettes.filter((p) => p.id !== id);
      setSavedPalettes(nextList);
      saveCustomPalettesList(nextList);
      if (paletteState.activePaletteId === id) {
        setPaletteState((prev) => ({
          ...prev,
          activePaletteId: 'default-studio',
          customEnabled: false,
        }));
      }
    },
    [paletteState.activePaletteId, savedPalettes],
  );

  const resetPalette = useCallback(() => {
    setPaletteState((prev) => ({
      ...prev,
      activePaletteId: 'default-studio',
      customEnabled: false,
      slots: theme === 'dark' ? { ...DEFAULT_DARK_SLOTS } : { ...DEFAULT_LIGHT_SLOTS },
    }));
  }, [theme]);

  const activeSlots = paletteState.customEnabled
    ? paletteState.slots
    : theme === 'dark'
      ? DEFAULT_DARK_SLOTS
      : DEFAULT_LIGHT_SLOTS;

  const allPalettes = [...PRESET_PALETTES, ...savedPalettes];

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        paletteState,
        activeSlots,
        savedPalettes,
        allPalettes,
        selectPalette,
        updatePaletteSlot,
        applyHarmonyFromMain,
        saveCustomPalette,
        deleteCustomPalette,
        resetPalette,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}

export function ThemeToggleButton({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className={`inline-flex items-center justify-center p-2 rounded-md border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 ${className}`}
    >
      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}

export function useProPlan(uid: string | null) {
  const storageKey = uid ? `koma_pro_${uid}` : 'koma_pro_guest';
  const [isPro, setIsPro] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem(storageKey) === 'true' ||
        localStorage.getItem('koma_pro_global') === 'true'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      const val =
        localStorage.getItem(storageKey) === 'true' ||
        localStorage.getItem('koma_pro_global') === 'true';
      setIsPro(val);
    } catch {
      setIsPro(false);
    }
  }, [storageKey]);

  const activatePro = useCallback(() => {
    setIsPro(true);
    try {
      localStorage.setItem(storageKey, 'true');
      localStorage.setItem('koma_pro_global', 'true');
    } catch {
      // ignore
    }
  }, [storageKey]);

  const deactivatePro = useCallback(() => {
    setIsPro(false);
    try {
      localStorage.removeItem(storageKey);
      localStorage.removeItem('koma_pro_global');
    } catch {
      // ignore
    }
  }, [storageKey]);

  return { isPro, activatePro, deactivatePro };
}
