/** Light, dark or follow the phone. Kept per device, since each screen and setting differs. */
export type ThemeChoice = 'auto' | 'light' | 'dark';

const KEY = 'bloom:theme';
const media = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch { /* storage blocked */ }
  return 'auto';
}

function apply(choice: ThemeChoice) {
  const root = document.documentElement;
  if (choice === 'auto') delete root.dataset.theme;
  else root.dataset.theme = choice;
  const dark = choice === 'dark' || (choice === 'auto' && !!media?.matches);
  // Colours the iPhone status bar and the browser toolbar to match.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#17121A' : '#FBF5F3');
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch { /* still apply for this session */ }
  apply(choice);
}

export function initTheme() {
  apply(getTheme());
  media?.addEventListener('change', () => apply(getTheme()));
}
