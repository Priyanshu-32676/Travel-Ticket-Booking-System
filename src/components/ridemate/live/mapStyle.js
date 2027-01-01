// The road map of a running ride: OpenFreeMap, made from OpenStreetMap. No key, no cookies and no limit, but also no guarantee.
// When it does not answer, the page uses the simple map of the other pages. See docs/RIDEMATE_MAPS.md.
const STYLE_URL = import.meta.env.VITE_LIVE_MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty';
// Left out: what a traveller does not need, what is slow to draw, and every border between countries.
const SKIP = /^(natural_earth|building-3d|boundary_|landuse_(pitch|track)|landcover_ice|poi_r20|poi_r7|highway-shield-us|road_shield_us|label_country|road_area_pattern|highway-name-path|.*_rail_hatching|aeroway_taxiway)/;
const PAINT = { background: { 'background-color': '#F4F5F8' }, water: { 'fill-color': '#BBD8F2' }, landuse_residential: { 'fill-color': '#ECEEF3' }, road_motorway: { 'line-color': '#FFD08A' }, road_trunk_primary: { 'line-color': '#FFE3AE' } };
// The same map at night. The first pattern that fits the name of a layer gives its colour; words get a dark edge.
const NIGHT = [[/^background/, '#121B33'], [/residential|hospital|school|cemetery/, '#151F3A'], [/^(park|landcover)/, '#16302F'], [/^water|^landcover_wetland/, '#0D2A4D'], [/_casing$/, '#0E162B'], [/motorway/, '#8A6233'], [/trunk_primary/, '#6E5636'], [/secondary_tertiary|_link$/, '#3F4C72'], [/rail/, '#3B4869'], [/^(road|bridge|tunnel)/, '#2C3859'], [/^(building|aeroway)/, '#1C2745']];
const NIGHT_WORDS = [[/^water/, '#7FB2EE'], [/^highway/, '#A9B5D0'], [/^poi/, '#93A1C2'], [/./, '#E3EAF8']];
const pick = (list, id) => list.find(([p]) => p.test(id))?.[1];
function atNight(l) {
  const paint = { ...l.paint }, c = pick(NIGHT, l.id);
  if (l.type === 'symbol') { if (paint['text-color']) Object.assign(paint, { 'text-color': pick(NIGHT_WORDS, l.id), 'text-halo-color': '#0E162B', 'text-halo-width': 1.2 }); } else if (c) {
    for (const k of Object.keys(paint)) if (/color$/.test(k)) paint[k] = c;
    delete paint['fill-pattern'];
    if (l.type === 'fill') paint['fill-color'] = c;
  }
  return { ...l, paint };
}
export const night = (style) => ({ ...style, layers: style.layers.map(atNight) });
let style = null;
export function loadStyle(dark = false) { return dark ? loadDay().then(night) : loadDay(); }
function loadDay() {
  style ??= fetch(STYLE_URL, { signal: AbortSignal.timeout?.(10000) }).then(async (r) => {
    if (!r.ok) throw new Error(`map ${r.status}`);
    const all = await r.json();
    const layers = all.layers.filter((l) => !SKIP.test(l.id)).map((l) => (PAINT[l.id] ? { ...l, paint: { ...l.paint, ...PAINT[l.id] } } : l));
    const used = new Set(layers.map((l) => l.source));
    return { ...all, sources: Object.fromEntries(Object.entries(all.sources).filter(([k]) => used.has(k))), layers };
  }).catch((e) => { style = null; throw e; });
  return style;
}

const pin = (color, letter) => `<svg width="34" height="42" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37C15 37 28 22.6 28 14A13 13 0 1 0 2 14C2 22.6 15 37 15 37Z" fill="${color}" stroke="#fff" stroke-width="2"/><text x="15" y="19" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">${letter}</text></svg>`;
export const PIN = {
  pickup: pin('#C2410C', 'A'), drop: pin('#047857', 'B'),
  stop: '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#fff;border:4px solid #101D3D;box-shadow:0 1px 3px rgb(0 0 0/.4)"></span>',
  me: '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#1D4ED8;border:3px solid #fff;box-shadow:0 0 0 6px rgb(29 78 216/.2)"></span>',
};
// Seen from above, with the front at the top, so that it can be turned into the direction it drives.
const CAR = '<rect x="17" y="10" width="22" height="38" rx="8" fill="#fff" stroke="#101D3D" stroke-width="2"/><path d="M20 21c5-3 11-3 16 0l-1.6 6H21.6z" fill="#101D3D"/><path d="M21 41h14l-1-5H22z" fill="#101D3D" opacity=".75"/><path d="M19.5 13.5h4M32.5 13.5h4" stroke="#F59E0B" stroke-width="2.4" stroke-linecap="round"/>';
const BIKE = '<rect x="25.5" y="8" width="5" height="13" rx="2.5" fill="#101D3D"/><rect x="25.5" y="36" width="5" height="13" rx="2.5" fill="#101D3D"/><path d="M18 21q10-5 20 0" fill="none" stroke="#101D3D" stroke-width="3" stroke-linecap="round"/><rect x="23" y="20" width="10" height="20" rx="5" fill="#fff" stroke="#101D3D" stroke-width="2"/><circle cx="28" cy="29" r="4.5" fill="#C2410C"/>';
export const vehicleSvg = (two) => `<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true"><circle class="live-halo" cx="28" cy="28" r="26"/><path class="live-nose" d="M28 0l6 8H22z"/>${two ? BIKE : CAR}</svg>`;
export const NO_LINE = { type: 'FeatureCollection', features: [] };
const flip = ([lat, lon]) => [lon, lat];
export const lineOf = (points) => (points?.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map(flip) } } : NO_LINE);
export function circleOf([lat, lon], meters) {
  const ring = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * 2 * Math.PI; return [lon + (meters * Math.sin(a)) / (111195 * Math.cos((lat * Math.PI) / 180)), lat + (meters * Math.cos(a)) / 111195]; });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
