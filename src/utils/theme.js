import { useSyncExternalStore } from 'react';

// The theme of the website: light, dark, or the one of the device (the default). public/theme.js sets it before the page is drawn.
const KEY = 'yaarido_theme';
export const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as device']];
const device = () => window.matchMedia?.('(prefers-color-scheme: dark)') ?? { matches: false };
let inMemory = null; // a private window keeps nothing
export function getTheme() {
  let v = inMemory;
  try { v = localStorage.getItem(KEY) ?? v; } catch { /* as above */ }
  return v === 'light' || v === 'dark' ? v : 'system';
}
export const isDark = () => { const t = getTheme(); return t === 'dark' || (t === 'system' && device().matches); };

const listeners = new Set();
function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((tell) => tell());
}
export function setTheme(value) {
  inMemory = value;
  try { if (value === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, value); } catch { /* as above */ }
  apply();
}
// The device goes dark in the evening, or another tab changes the choice.
export function watchTheme() {
  device().addEventListener?.('change', apply);
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { inMemory = null; apply(); } });
}
const subscribe = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };
export const useTheme = () => useSyncExternalStore(subscribe, getTheme, () => 'system');
export const useDark = () => useSyncExternalStore(subscribe, isDark, () => false);
