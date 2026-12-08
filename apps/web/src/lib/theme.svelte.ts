import {
  applyResolvedThemeToDocument,
  parseThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference
} from './theme-utils.js';

export {
  applyResolvedThemeToDocument,
  parseThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference
};

function readStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function writeStoredPreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

class ThemeStore {
  preference = $state<ThemePreference>('system');
  systemPrefersDark = $state(false);
  resolved = $derived<ResolvedTheme>(resolveTheme(this.preference, this.systemPrefersDark));
  isDark = $derived(this.resolved === 'dark');

  private mediaQuery: MediaQueryList | null = null;
  private initialized = false;

  init(): () => void {
    if (typeof window === 'undefined') return () => {};

    this.preference = readStoredPreference();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    this.mediaQuery = mq;
    this.systemPrefersDark = mq.matches;
    applyResolvedThemeToDocument(resolveTheme(this.preference, this.systemPrefersDark));

    const handleMediaChange = (event: MediaQueryListEvent) => {
      this.systemPrefersDark = event.matches;
      applyResolvedThemeToDocument(resolveTheme(this.preference, this.systemPrefersDark));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      this.preference = parseThemePreference(event.newValue);
      applyResolvedThemeToDocument(resolveTheme(this.preference, this.systemPrefersDark));
    };

    mq.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    this.initialized = true;

    return () => {
      mq.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
      this.initialized = false;
    };
  }

  setPreference(next: ThemePreference): void {
    this.preference = next;
    writeStoredPreference(next);
    const systemDark = this.initialized
      ? this.systemPrefersDark
      : (this.mediaQuery?.matches ?? false);
    applyResolvedThemeToDocument(resolveTheme(next, systemDark));
  }
}

export const themeStore = new ThemeStore();
