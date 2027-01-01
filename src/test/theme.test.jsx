import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemeSwitch from '../components/common/ThemeSwitch';
import { TONES } from '../../design/tones';
import { getTheme, isDark, setTheme, watchTheme } from '../utils/theme';

const html = document.documentElement;
let device;
const startFile = () => new Function(readFileSync('public/theme.js', 'utf8'))(); // as the browser runs it, before the page is drawn
beforeEach(() => {
  device = { matches: false, tell: null, addEventListener: (_, f) => { device.tell = f; }, removeEventListener() {} };
  vi.stubGlobal('matchMedia', () => device);
});
afterEach(() => { act(() => setTheme('system')); html.classList.remove('dark'); localStorage.clear(); vi.unstubAllGlobals(); });

describe('the theme', () => {
  it('is the one of the device until somebody chooses, and follows the device while the page is open', () => {
    expect([getTheme(), isDark()]).toEqual(['system', false]);
    watchTheme();
    device.matches = true; device.tell();
    expect([isDark(), html.classList.contains('dark')]).toEqual([true, true]);
  });

  it('is chosen with the switch, kept, and left again for the one of the device', () => {
    render(<ThemeSwitch names />);
    expect(screen.getByRole('radio', { name: 'Same as device' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect([localStorage.getItem('yaarido_theme'), html.classList.contains('dark')]).toEqual(['dark', true]);
    fireEvent.click(screen.getByRole('radio', { name: 'Same as device' }));
    expect([localStorage.getItem('yaarido_theme'), html.classList.contains('dark')]).toEqual([null, false]);
  });

  it('changes with the arrow keys, like every group of choices', () => {
    render(<ThemeSwitch />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Same as device' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Light' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveFocus();
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('follows a choice made in another tab', () => {
    watchTheme();
    localStorage.setItem('yaarido_theme', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'yaarido_theme' }));
    expect(html.classList.contains('dark')).toBe(true);
  });

  it.each([['dark', false, true], ['light', true, false], [null, true, true], [null, false, false], ['nonsense', false, false]])('is set before the page is drawn: chosen %s, device dark %s', (chosen, dark, result) => {
    if (chosen) localStorage.setItem('yaarido_theme', chosen);
    device.matches = dark;
    startFile();
    expect(html.classList.contains('dark')).toBe(result);
    expect(isDark()).toBe(result);
  });
});

// WCAG 2.2 AA: 4.5 for text. Each text colour in use, on the surfaces it stands on, in both themes.
const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
describe.each([['light', 0], ['dark', 1]])('the colours of the %s theme', (_, i) => {
  const { t, b, x } = TONES, low = [];
  const check = (name, text, surface) => { const r = ratio(text[i], surface[i]); if (r < 4.5) low.push(`${name}: ${r.toFixed(2)}`); };
  it('can be read', () => {
    for (const [name, surface] of [['card', b.white], ['page', x.page], ['grey', b.slate[100]], ['groove', x.track], ['raised', x.raise]]) {
      check(`ink on ${name}`, t.ink, surface);
      for (const step of [600, 700, 800, 900]) check(`slate ${step} on ${name}`, t.slate[step], surface);
    }
    for (const surface of [b.white, x.page]) for (const [name, step] of [['emerald', 700], ['action', 700], ['amber', 800], ['rose', 700], ['red', 700], ['brand', 700], ['sky', 800]]) check(name, t[name][step], surface);
    for (const [name, step] of [['emerald', 800], ['amber', 900], ['rose', 700], ['red', 800], ['sky', 800], ['blue', 900], ['brand', 800]]) check(`${name} on its own tint`, t[name][step], b[name][50]);
    expect(low).toEqual([]);
  });
});
