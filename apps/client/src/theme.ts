import { DEFAULT_THEME, type Theme, isTheme } from '@voice/core';
import { desktop } from './dictation';

/** Also read by `public/theme.js`. */
const KEY = 'theme';
const TRANSITION_MS = 220;

function stored(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return isTheme(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

let current: Theme = desktop ? DEFAULT_THEME : stored();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

function update(value: Theme): void {
  current = value;
  listeners.forEach((listener) => listener());
}

/** Colors fade only while the theme changes; otherwise every hover would lag behind the pointer. */
function fade(): void {
  document.documentElement.classList.add('theme-changing');
  clearTimeout(timer);
  timer = setTimeout(() => document.documentElement.classList.remove('theme-changing'), TRANSITION_MS);
}

function applyToPage(value: Theme): void {
  if (value === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
}

export const theme = {
  get: (): Theme => current,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set: (value: Theme): void => {
    update(value);
    if (desktop) {
      // Electron changes `prefers-color-scheme` for all windows, menus and the title bar.
      void desktop.setTheme(value);
      return;
    }
    fade();
    applyToPage(value);
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Storage is blocked: the choice lasts until the page closes.
    }
  },
};

async function applySystemAccent(): Promise<void> {
  const color = await desktop?.getAccentColor();
  if (color && /^#[\da-f]{6}$/i.test(color)) document.documentElement.style.setProperty('--system-accent', color);
}

export function startTheme(): void {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', fade);
  if (desktop) {
    void desktop.getTheme().then(update);
    void applySystemAccent();
    // Someone who changed the accent color in System Settings comes back through a focus event.
    window.addEventListener('focus', () => void applySystemAccent());
    return;
  }
  // Another tab changed the theme.
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    fade();
    update(stored());
    applyToPage(current);
  });
}
