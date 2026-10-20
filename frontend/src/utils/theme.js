import shared from '../../../shared/themes.json';

export const THEMES = shared.themes;
export const DEFAULT_THEME = shared.default;
const STORAGE_KEY = 'groupites-theme';

const isTheme = (id) => THEMES.some((t) => t.id === id);

// Last theme picked on this browser. Older builds stored 'light'/'dark'.
export function getStoredTheme() {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'dark') return 'espresso';
  return isTheme(stored) ? stored : DEFAULT_THEME;
}

// Switch the whole page to a theme and remember it on this browser
export function applyTheme(id) {
  const theme = isTheme(id) ? id : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;
  window.localStorage.setItem(STORAGE_KEY, theme);
  return theme;
}
