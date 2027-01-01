// The colours of Yaarido in two themes. Each is a variable, so that one class name is right in both: a page never asks which theme is on.
// t = text, b = surface, l = line (border, divider, ring). [light, dark]
export const TONES = {
  t: {
    ink: ['#101D3D', '#F1F5FD'],
    slate: { 200: ['#E4E7EC', '#33415F'], 300: ['#D0D5DD', '#5A6A93'], 400: ['#98A2B3', '#7D8CB0'], 500: ['#667085', '#9AA7C4'], 600: ['#566074', '#AEB9D2'], 700: ['#3B4759', '#CBD4E6'], 800: ['#1D2939', '#E2E8F5'], 900: ['#101828', '#F1F5FD'], 950: ['#0B111D', '#F8FAFF'] },
    emerald: { 600: ['#1A8761', '#4FCB98'], 700: ['#16805B', '#63D6A6'], 800: ['#11664A', '#7EDDB5'], 900: ['#0E523C', '#A5E9CC'] },
    brand: { 600: ['#1d4ed8', '#8FB0FF'], 700: ['#1e40af', '#9DBAFF'], 800: ['#1e3a8a', '#ABC3FF'], 900: ['#172554', '#C6D6FF'] },
    action: { 600: ['#ea580c', '#FF9A56'], 700: ['#C2410C', '#FF9F5E'], 800: ['#9a3412', '#FFB484'] },
    amber: { 600: ['#d97706', '#F2B64A'], 700: ['#b45309', '#F5C15F'], 800: ['#92400e', '#F8CF85'], 900: ['#78350f', '#FADBA3'], 950: ['#451a03', '#FCE7C2'] },
    red: { 600: ['#dc2626', '#FF8A92'], 700: ['#b91c1c', '#FF9AA1'], 800: ['#991b1b', '#FFACB2'], 900: ['#7f1d1d', '#FFC4C8'] },
    rose: { 600: ['#e11d48', '#FF8A9A'], 700: ['#be123c', '#FF9BAA'], 800: ['#9f1239', '#FFAEBA'], 900: ['#881337', '#FFC4CC'], 950: ['#4c0519', '#FFDBE0'] },
    sky: { 700: ['#0369a1', '#7CC6F2'], 800: ['#075985', '#93D0F5'], 950: ['#082f49', '#D3ECFC'] },
    blue: { 800: ['#1e40af', '#ABC3FF'], 900: ['#1e3a8a', '#C6D6FF'], 950: ['#172554', '#DEE7FF'] },
    green: { 800: ['#166534', '#7EDDB5'] },
  },
  b: {
    white: ['#FFFFFF', '#141E38'],
    ink: ['#101D3D', '#2A3E73'],
    slate: { 50: ['#F7F8FA', '#0B1326'], 100: ['#F1F3F6', '#1F2B4A'], 200: ['#E4E7EC', '#2B385B'], 300: ['#D0D5DD', '#415078'], 400: ['#98A2B3', '#6B7AA0'] },
    emerald: { 50: ['#EDF8F3', '#10302C'], 100: ['#D5EFE2', '#164038'] },
    brand: { 50: ['#eff4fb', '#1A2A52'], 100: ['#dbe6f6', '#213466'], 600: ['#1d4ed8', '#5E8BF0'] },
    action: { 50: ['#fff7ed', '#30231F'] },
    orange: { 50: ['#fff7ed', '#30231F'], 100: ['#ffedd5', '#452F24'] },
    amber: { 50: ['#fffbeb', '#312A1C'], 100: ['#fef3c7', '#463A1F'] },
    red: { 50: ['#fef2f2', '#391D28'], 100: ['#fee2e2', '#4B2431'] },
    rose: { 50: ['#fff1f2', '#391D28'] },
    sky: { 50: ['#f0f9ff', '#12304A'] },
    blue: { 50: ['#eff6ff', '#182B55'] },
  },
  l: {
    ink: ['#101D3D', '#9DB4EE'],
    slate: { 100: ['#F1F3F6', '#202C4B'], 200: ['#E4E7EC', '#2A3759'], 300: ['#D0D5DD', '#415078'], 400: ['#98A2B3', '#6B7AA0'], 500: ['#667085', '#8C9ABD'] },
    emerald: { 200: ['#ABDFC7', '#1F5A4A'], 600: ['#1A8761', '#3FAC7E'], 700: ['#16805B', '#4FCB98'] },
    brand: { 200: ['#bfd3ee', '#2E4684'], 700: ['#1e40af', '#8FB0FF'] },
    action: { 700: ['#C2410C', '#FF9F5E'] },
    orange: { 100: ['#ffedd5', '#4F3628'], 200: ['#fed7aa', '#7A4F31'] },
    amber: { 200: ['#fde68a', '#5C4B22'], 300: ['#fcd34d', '#806628'] },
    red: { 200: ['#fecaca', '#6B2F3C'], 300: ['#fca5a5', '#8A3F4D'] },
    rose: { 200: ['#fecdd3', '#6B2F3C'], 300: ['#fda4af', '#8A3F4D'], 600: ['#e11d48', '#FF8A9A'] },
    sky: { 200: ['#bae6fd', '#215073'] },
    blue: { 200: ['#bfdbfe', '#2E4684'] },
  },
  // Parts of drawings and shadows in src/index.css.
  x: { shade: ['#101D3D', '#000000'], page: ['#F7F8FA', '#070B18'], road: ['#D0D5DD', '#415078'], tint: ['#EAF3FF', '#1A2A52'], veil: ['#101D3D', '#04070F'],
    // track and raise: a groove and the part that lies raised in it. live: the card of a journey on the road.
    track: ['#F1F3F6', '#0E1830'], raise: ['#FFFFFF', '#344673'], live: ['#101D3D', '#1E3064'] },
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const walk = (see) => {
  for (const [kind, families] of Object.entries(TONES)) for (const [name, v] of Object.entries(families)) {
    if (Array.isArray(v)) see(kind, name, null, v); else for (const [step, pair] of Object.entries(v)) see(kind, name, step, pair);
  }
};
const key = (kind, name, step) => `--${kind}-${name}${step ? `-${step}` : ''}`;
const set = (theme) => { const out = {}; walk((kind, name, step, pair) => { out[key(kind, name, step)] = rgb(pair[theme]); }); return out; };
// For the theme of Tailwind: { ink: 'rgb(var(--t-ink) / <alpha-value>)', slate: { 50: … } }, with the colours that are the same in both themes left as they are.
export function colours(kind, all) {
  const out = {};
  walk((k, name, step) => {
    if (k !== kind) return;
    const value = `rgb(var(${key(k, name, step)}) / <alpha-value>)`;
    if (step) out[name] = { ...(out[name] ?? all[name]), [step]: value };
    else out[name] = typeof all[name] === 'object' ? { ...all[name], DEFAULT: value } : value;
  });
  return out;
}

// A dark navy or an orange area looks the same in both themes, so what stands on it keeps its light-theme colours …
const KEEPS = ['.bg-ink', '.bg-hero', '.bg-glow', '.on-dark', '.btn-primary', '.btn-glow', '.rm-btn-primary', '.service-glow', '.home-hero', '.home-top', '.live-step', '.live-note', '.plate', '.always-light', '.maplibregl-ctrl'];
// … and a card, a field or a sheet that lies on such an area is dark again.
const TURNS = ['.bg-white', '.bg-slate-50', '.bg-slate-100', '.card-surface', '.rm-card', '.btn-secondary', '.rm-btn-secondary', '.field-input', '.rm-input', '.pick-field', '.pick-card', '.dialog', '.rm-sheet', '.go-search', '.home-services', '.live-control', '.live-sheet', '.list-card', '.trip', '.tear', '.journey-card:not(.is-live)', '.quick-icon', '.chip', '.rm-chip', '.badge'];
export const tonesPlugin = ({ addBase }) => {
  // Written as [class~=…]: with a plain class name Tailwind would copy the whole list into every rule that applies that class.
  const many = (list) => list.map((s) => `.dark ${s.replace(/^\.([\w-]+)/, '[class~="$1"]')}`).join(', ');
  const surfaces = ['--b-white', '--b-ink', '--x-shade', '--x-page', '--x-veil', '--x-track', '--x-raise', '--x-live'];
  const text = (vars) => Object.fromEntries(Object.entries(vars).filter(([k]) => !surfaces.includes(k)));
  addBase({
    ':root': { 'color-scheme': 'light', ...set(0) },
    // Paper is white: a receipt is printed in the light colours.
    '@media screen': { '.dark': { 'color-scheme': 'dark', ...set(1) }, [many(KEEPS)]: text(set(0)), [many(TURNS)]: text(set(1)) },
  });
};
