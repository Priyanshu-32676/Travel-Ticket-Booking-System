import { type GeoRequest, type Point, simplifyLine } from './geo.ts';

// A ride with stops is asked for one part at a time. With stops in one request the answer was 343 km where the parts are 141 and 133.
export function olaRequests(req: GeoRequest): GeoRequest[] {
  if (req.op !== 'route') return [req];
  return req.request.w.slice(1).map((p, i) => ({ op: 'route', request: { w: [req.request.w[i], p] }, credits: 1 }));
}

// Fixed hosts and paths keep the Edge Function from becoming an open proxy.
export function olaUrl(req: GeoRequest, key: string) {
  const url = new URL('https://api.olamaps.io');
  if (req.op === 'autocomplete') {
    url.pathname = '/places/v1/autocomplete';
    url.searchParams.set('input', req.request.t);
  } else if (req.op === 'reverse') {
    url.pathname = '/places/v1/reverse-geocode';
    url.searchParams.set('latlng', req.request.p.join(','));
  } else {
    // Not "directions/basic": it gave Vijayawada to Hyderabad as 14 hours.
    url.pathname = '/routing/v1/directions';
    const w = req.request.w;
    url.searchParams.set('origin', w[0].join(','));
    url.searchParams.set('destination', w[w.length - 1].join(','));
    url.searchParams.set('alternatives', 'true');
  }
  url.searchParams.set('api_key', key);
  return url;
}

const states = new Set(('Andaman and Nicobar Islands|Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chandigarh|Chhattisgarh|Dadra and Nagar Haveli and Daman and Diu|Delhi|Goa|Gujarat|Haryana|Himachal Pradesh|Jammu and Kashmir|Jharkhand|Karnataka|Kerala|Ladakh|Lakshadweep|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Puducherry|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal').toLowerCase().split('|'));
const oldStates: Record<string, string> = {
  'orissa': 'Odisha', 'pondicherry': 'Puducherry', 'uttaranchal': 'Uttarakhand',
  'national capital territory of delhi': 'Delhi', 'nct of delhi': 'Delhi',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
};
const text = (v: unknown): string | null => typeof v === 'string' && v.trim() ? v.trim() : null;

// Ola uses latitude/longitude encoded polylines at precision 5.
export function decodeOlaPolyline(encoded: unknown): Point[] {
  if (typeof encoded !== 'string' || encoded.length > 2_000_000) return [];
  const input = encoded;
  let i = 0, lat = 0, lng = 0;
  const points: Point[] = [];
  function next() {
    let result = 0, shift = 0, byte: number;
    do {
      if (i >= input.length || shift > 30) throw new Error('INVALID_POLYLINE');
      byte = input.charCodeAt(i++) - 63;
      if (byte < 0 || byte > 63) throw new Error('INVALID_POLYLINE');
      result += (byte & 31) * 2 ** shift;
      shift += 5;
    } while (byte >= 32);
    return result % 2 ? -(Math.floor(result / 2) + 1) : Math.floor(result / 2);
  }
  try {
    while (i < input.length) {
      lat += next(); lng += next();
      const p: Point = [lat / 1e5, lng / 1e5];
      if (Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) return [];
      points.push(p);
    }
  } catch { return []; }
  return points;
}

// Provider responses are reduced to the existing RideMate location shape.
// deno-lint-ignore no-explicit-any
function place(p: any, prediction: boolean) {
  const location = p?.geometry?.location;
  const lat = location?.lat, lon = location?.lng;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < 6 || lat > 37.6 || lon < 68 || lon > 97.6) return null;
  const components: { types?: string[]; long_name?: string; short_name?: string }[] = Array.isArray(p.address_components) ? p.address_components : [];
  const component = (type: string) => text(components.find(c => c.types?.includes(type))?.long_name);
  const terms: string[] = Array.isArray(p.terms) ? p.terms.map((t: {value?: string}) => text(t.value)).filter(Boolean) : [];
  const country = component('country') || terms[terms.length - 1];
  if (country && country.toLowerCase() !== 'india') return null;
  // Predictions do not always carry structured address components.
  const stateIndex = terms.findIndex(t => states.has(t.toLowerCase()));
  const rawState = component('administrative_area_level_1') || (stateIndex >= 0 ? terms[stateIndex] : null);
  const city = component('locality') || (prediction && stateIndex > 0 ? terms[stateIndex - 1] : null);
  const postcode = component('postal_code');
  const state = rawState === 'Andhra Pradesh' && (/^50\d/.test(postcode ?? '') || (!postcode && city === 'Hyderabad'))
    ? 'Telangana' : rawState ? oldStates[rawState.toLowerCase()] || rawState : null;
  const formattedAddress = text(p.formatted_address) || text(p.description) || terms.join(', ');
  const displayName = text(p.name) || text(p.structured_formatting?.main_text) || formattedAddress;
  if (!formattedAddress || !displayName) return null;
  return { displayName, formattedAddress, latitude: lat, longitude: lon, city,
    district: component('administrative_area_level_2'), state, postcode,
    countryCode: 'in', placeId: text(p.place_id), source: 'ola' };
}

type Route = { distanceMeters: number; durationSeconds: number; coordinates: Point[] };

function fewer(full: Point[]) {
  let tolerance = 0.00005, line = simplifyLine(full, tolerance);
  while (line.length > 4000) line = simplifyLine(line, tolerance *= 2);
  return line;
}

// deno-lint-ignore no-explicit-any
function readRoute(route: any): Route | null {
  if (!Array.isArray(route?.legs) || !route.legs.length) return null;
  const distanceMeters = Math.round(route.legs.reduce((n: number, l: {distance: number}) => n + Number(l.distance), 0));
  const durationSeconds = Math.round(route.legs.reduce((n: number, l: {duration: number}) => n + Number(l.duration), 0));
  const coordinates = decodeOlaPolyline(route.overview_polyline);
  return distanceMeters > 0 && durationSeconds > 0 && coordinates.length > 1 ? { distanceMeters, durationSeconds, coordinates } : null;
}

export function joinRoutes(parts: { route: Route }[]) {
  return { route: {
    distanceMeters: parts.reduce((n, p) => n + p.route.distanceMeters, 0),
    durationSeconds: parts.reduce((n, p) => n + p.route.durationSeconds, 0),
    coordinates: fewer(parts.flatMap((p, i) => i ? p.route.coordinates.slice(1) : p.route.coordinates)),
  } };
}

// deno-lint-ignore no-explicit-any
export function compactOlaAnswer(op: GeoRequest['op'], data: any) {
  const status = String(data?.status || '').toLowerCase();
  if (status === 'zero_results' && op !== 'route') return { results: [] };
  if (status && status !== 'ok' && status !== 'success') return null;
  if (op === 'route') {
    if (!Array.isArray(data?.routes)) return null;
    // The shortest way that takes at most a tenth longer than the fastest one. The fare follows the distance.
    // deno-lint-ignore no-explicit-any
    const routes = data.routes.slice(0, 5).map((r: any) => readRoute(r)).filter((r: Route | null): r is Route => !!r);
    if (!routes.length) return null;
    const fastest = Math.min(...routes.map((r: Route) => r.durationSeconds));
    const best = routes.filter((r: Route) => r.durationSeconds <= fastest * 1.1).sort((x: Route, y: Route) => x.distanceMeters - y.distanceMeters)[0];
    return { route: { ...best, coordinates: fewer(best.coordinates) } };
  }
  const items = op === 'autocomplete' ? data?.predictions : data?.results;
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const results = items.map(p => place(p, op === 'autocomplete')).filter(p => {
    if (!p) return false;
    const id = p.placeId || p.formattedAddress;
    if (seen.has(id)) return false;
    seen.add(id); return true;
  }).slice(0, op === 'reverse' ? 1 : 8);
  return { results };
}
