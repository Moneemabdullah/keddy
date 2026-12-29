import { STORAGE_KEYS, DEFAULT_SETTINGS } from './constants.js';

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme; // 'auto' follows the system
}

export async function loadTheme() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  applyTheme(stored[STORAGE_KEYS.SETTINGS]?.theme ?? DEFAULT_SETTINGS.theme);
}
