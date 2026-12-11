/**
 * OpvangRadar NL — Accessible Light / Dark Theme Manager
 */

import { STORAGE_KEYS } from '../repositories/articleRepository.js';

const THEME_COLORS = Object.freeze({
  light: '#143d39',
  dark: '#0e1917',
});

/**
 * Normalizes a theme value to `'light'` or `'dark'`.
 *
 * @param {unknown} value
 * @returns {'light' | 'dark'}
 */
export function normalizeTheme(value) {
  return value === 'dark' ? 'dark' : 'light';
}

/**
 * Reads the initial theme from localStorage, falling back to OS preference or `'light'`.
 *
 * @param {Storage | null} [storage]
 * @param {typeof window.matchMedia | null} [matchMediaFn]
 * @returns {'light' | 'dark'}
 */
export function getInitialTheme(
  storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
  matchMediaFn = typeof globalThis.matchMedia === 'function'
    ? globalThis.matchMedia.bind(globalThis)
    : null
) {
  if (storage) {
    try {
      const saved = storage.getItem(STORAGE_KEYS.theme);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed === 'light' || parsed === 'dark') {
          return parsed;
        }
      }
    } catch {
      // Ignore storage read or JSON errors
    }
  }

  if (typeof matchMediaFn === 'function') {
    try {
      if (matchMediaFn('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // Ignore matchMedia errors
    }
  }

  return 'light';
}

/**
 * Applies `data-theme` to `document.documentElement` and updates theme-color meta tag.
 *
 * @param {'light' | 'dark'} theme
 * @param {Document} [doc]
 */
export function applyTheme(theme, doc = globalThis.document) {
  const normalized = normalizeTheme(theme);
  if (doc?.documentElement) {
    doc.documentElement.setAttribute('data-theme', normalized);
  }
  const metaTheme = doc?.querySelector?.('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', THEME_COLORS[normalized]);
  }
  return normalized;
}

/**
 * Updates toggle button label, `aria-label`, and `aria-pressed` state.
 *
 * @param {HTMLElement | null} buttonEl
 * @param {'light' | 'dark'} theme
 */
function syncToggleButton(buttonEl, theme) {
  if (!buttonEl) return;
  const isDark = theme === 'dark';
  buttonEl.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  buttonEl.setAttribute(
    'aria-label',
    isDark ? 'Schakel over naar licht thema' : 'Schakel over naar donker thema'
  );
  buttonEl.textContent = isDark ? 'Licht thema' : 'Donker thema';
}

/**
 * Initializes the theme system and wires the header toggle button.
 *
 * @param {HTMLElement | null} buttonEl
 * @param {{ storage?: Storage | null, doc?: Document, matchMediaFn?: typeof window.matchMedia | null, onStorageError?: () => void }} [options]
 * @returns {{ getTheme: () => 'light' | 'dark', setTheme: (next: 'light' | 'dark') => void }}
 */
export function initThemeToggle(
  buttonEl,
  {
    storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
    doc = globalThis.document,
    matchMediaFn = typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia.bind(globalThis)
      : null,
    onStorageError = null,
  } = {}
) {
  let currentTheme = applyTheme(getInitialTheme(storage, matchMediaFn), doc);
  syncToggleButton(buttonEl, currentTheme);

  const setTheme = (nextTheme) => {
    currentTheme = applyTheme(nextTheme, doc);
    syncToggleButton(buttonEl, currentTheme);
    if (storage) {
      try {
        storage.setItem(STORAGE_KEYS.theme, currentTheme);
      } catch {
        if (typeof onStorageError === 'function') {
          onStorageError();
        }
      }
    }
  };

  if (buttonEl) {
    buttonEl.addEventListener('click', () => {
      setTheme(currentTheme === 'dark' ? 'light' : 'dark');
    });
  }

  return {
    getTheme: () => currentTheme,
    setTheme,
  };
}
