import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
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

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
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
