import shared from '../../../shared/themes.json';

// Theme = colour palette (Warm Latte, Blush, ...). Mode = its light or dark version, or 'system' to
// follow the device. Both are set on <html> (data-theme, data-mode) and styled in index.css.
export const THEMES = shared.themes;
export const DEFAULT_THEME = shared.default;
export const MODES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match my device' },
];
const STORAGE_KEY = 'groupites-theme';
const MODE_KEY = 'groupites-mode';

const isTheme = (id) => THEMES.some((t) => t.id === id);
const isMode = (mode) => MODES.some((m) => m.value === mode);
// "espresso" (and "dark" in older builds) was the dark theme: now Warm Latte in dark mode
const wasDarkTheme = (id) => id === 'espresso' || id === 'dark';

// Last theme picked on this browser
export function getStoredTheme() {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (wasDarkTheme(stored)) return DEFAULT_THEME;
  return isTheme(stored) ? stored : DEFAULT_THEME;
}

// Last mode picked on this browser
export function getStoredMode() {
  const stored = window.localStorage.getItem(MODE_KEY);
  if (isMode(stored)) return stored;
  return wasDarkTheme(window.localStorage.getItem(STORAGE_KEY)) ? 'dark' : 'light';
}

const prefersDark = () => Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
// 'system' -> 'light' or 'dark' right now
export const resolveMode = (mode) => (mode === 'system' ? (prefersDark() ? 'dark' : 'light') : mode === 'dark' ? 'dark' : 'light');

// Switch the whole page to a theme and remember it on this browser. Returns the theme applied.
export function applyTheme(id) {
  const theme = wasDarkTheme(id) ? DEFAULT_THEME : isTheme(id) ? id : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;
  window.localStorage.setItem(STORAGE_KEY, theme);
  return theme;
}

// Switch to the light or dark version and remember it. Returns the mode applied.
export function applyMode(mode) {
  const value = isMode(mode) ? mode : 'light';
  document.documentElement.dataset.mode = resolveMode(value);
  window.localStorage.setItem(MODE_KEY, value);
  return value;
}

// Theme + mode from the account. An old "espresso" theme comes back as Warm Latte + dark.
export function fromAccount(theme, mode) {
  return { theme: wasDarkTheme(theme) ? DEFAULT_THEME : theme, mode: isMode(mode) ? mode : wasDarkTheme(theme) ? 'dark' : null };
}
