// Loads the Maps JavaScript API of Google once, and only when the owner has set a key. See docs/RIDEMATE_MAPS.md.
export const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY ?? '';
export const GOOGLE_MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_ID ?? '';
let loading = null;
const refused = new Set();
// Google calls this when the key, the website or the billing is not accepted. Every open map then changes to the other one.
export function onRefused(tell) { refused.add(tell); return () => refused.delete(tell); }

export function loadGoogle(key = GOOGLE_KEY) {
  loading ??= new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('Google Maps did not answer')), 12000);
    window.gm_authFailure = () => { reject(new Error('Google Maps refused the key')); refused.forEach((tell) => tell()); };
    window.ridemateGoogleReady = () => { clearTimeout(late); resolve(window.google.maps); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: 'quarterly', region: 'IN', language: 'en', loading: 'async', auth_referrer_policy: 'origin', callback: 'ridemateGoogleReady' })}`;
    s.onerror = () => { clearTimeout(late); reject(new Error('Google Maps could not be loaded')); };
    document.head.append(s);
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

// An element of our own on the map, kept at a place on the earth. Works with and without a map ID.
export function makeOverlay(maps) {
  return class Overlay extends maps.OverlayView {
    constructor(el, at, map, { bottom = false, z = 1 } = {}) { super(); this.el = el; this.at = at; el.style.cssText += `position:absolute;z-index:${z};transform:translate(-50%,${bottom ? '-100%' : '-50%'});will-change:left,top`; this.setMap(map); }
    onAdd() { this.getPanes().overlayMouseTarget.append(this.el); }
    onRemove() { this.el.remove(); }
    draw() { const p = this.getProjection()?.fromLatLngToDivPixel(new maps.LatLng(this.at[0], this.at[1])); if (p) { this.el.style.left = `${p.x}px`; this.el.style.top = `${p.y}px`; } }
    move(at) { this.at = at; this.draw(); }
  };
}

// The middle of the picture that puts a place `down` pixels below the middle, on a map turned by `heading`.
export function shifted([lat, lon], down, zoom, heading = 0) {
  const meters = (down * 156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom, r = (heading * Math.PI) / 180;
  return { lat: lat + (meters * Math.cos(r)) / 111195, lng: lon + (meters * Math.sin(r)) / (111195 * Math.cos((lat * Math.PI) / 180)) };
}
