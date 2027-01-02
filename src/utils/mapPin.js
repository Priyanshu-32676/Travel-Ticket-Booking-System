import L from 'leaflet';
import { isTwoWheeler } from './rideFormat';

// Drawn in code: no image files, and the letters work without colour.
const cache = {};
const make = (key, html, size, anchor) => (cache[key] ??= L.divIcon({ className: '', html, iconSize: size, iconAnchor: anchor }));
const pin = (color, text) => `<svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37C15 37 28 22.6 28 14A13 13 0 1 0 2 14C2 22.6 15 37 15 37Z" fill="${color}" stroke="#fff" stroke-width="2"/><text x="15" y="19" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#fff">${text}</text></svg>`;
const ICONS = {
  pickup: () => make('a', pin('#C2410C', 'A'), [30, 38], [15, 37]),
  destination: () => make('b', pin('#047857', 'B'), [30, 38], [15, 37]),
  place: () => make('p', pin('#C2410C', ''), [30, 38], [15, 37]),
  stop: () => make('s', '<span style="display:block;width:14px;height:14px;border-radius:50%;background:#fff;border:4px solid #101D3D;box-shadow:0 1px 3px rgb(0 0 0/.4)"></span>', [14, 14], [7, 7]),
  me: () => make('m', '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#1D4ED8;border:3px solid #fff;box-shadow:0 0 0 6px rgb(29 78 216/.2)"></span>', [16, 16], [8, 8]),
};
// Lucide "car" and "bike" outlines.
const CAR = '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>';
const BIKE = '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>';
export const mapIcon = (kind) => (ICONS[kind] ?? ICONS.place)();
export function vehicleIcon(type, { active = false, stale = false } = {}) {
  const two = isTwoWheeler(type);
  const color = stale ? '#667085' : active ? '#C2410C' : '#101D3D';
  return make(`v${two}${color}`, `<span style="display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgb(16 29 61/.35)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${two ? BIKE : CAR}</svg></span>`, [40, 40], [20, 20]);
}
