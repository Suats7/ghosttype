import { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ColorSchemePreference } from '../types.ts';
import {
  COLOR_SCHEME_STORAGE_KEY,
  applySchemeToMeta,
  getStoredSchemePreference,
  toggleTwoStateScheme,
} from '../services/themeService.ts';

interface ThemeToggleProps {
  onPreferenceChange?: (pref: ColorSchemePreference) => void;
}

export function ThemeToggle({ onPreferenceChange }: ThemeToggleProps) {
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== COLOR_SCHEME_STORAGE_KEY) {
        return;
      }
      const next: ColorSchemePreference =
        event.newValue === 'light' || event.newValue === 'dark'
          ? event.newValue
          : 'system';
      applySchemeToMeta(next);
      onPreferenceChange?.(next);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [onPreferenceChange]);

  const handleToggle = () => {
    const next = toggleTwoStateScheme();
    onPreferenceChange?.(next);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title="Temayı değiştir (Açık / Koyu)"
      data-scheme-pref={getStoredSchemePreference()}
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] cursor-pointer"
    >
      <span className="if-dark inline-flex items-center gap-1.5">
        <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
        <span className="hidden sm:inline">Açık Tema</span>
        <span className="sr-only">Açık temaya geç</span>
      </span>
      <span className="if-light inline-flex items-center gap-1.5">
        <Moon className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        <span className="hidden sm:inline">Koyu Tema</span>
        <span className="sr-only">Koyu temaya geç</span>
      </span>
    </button>
  );
}
