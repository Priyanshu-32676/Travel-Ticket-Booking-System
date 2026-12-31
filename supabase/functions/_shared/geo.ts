import { NETLIFY_SITE } from './site.ts';
// Address search, address lookup and road routes: input rules, provider requests and compact answers.
// Everything here is pure so that it can be tested without a network.
export type Point = [number, number]; // latitude, longitude
export type GeoRequest =
  | { op: 'autocomplete'; request: { t: string }; credits: number }
  | { op: 'reverse'; request: { p: Point }; credits: number }
  | { op: 'route'; request: { w: Point[] }; credits: number };

const MAX_POINTS = 4000; // configure_ride stores at most 5000
const inIndia = ([lat, lon]: Point) => lat >= 6 && lat <= 37.6 && lon >= 68 && lon <= 97.6;
const round = (n: number, places: number) => Number(n.toFixed(places));

function point(value: unknown, places: number): Point {
  if (!Array.isArray(value) || value.length !== 2 || !value.every((n) => typeof n === 'number' && Number.isFinite(n))) throw new Error('INVALID_INPUT');
  const p: Point = [round(value[0], places), round(value[1], places)];
  if (!inIndia(p)) throw new Error('OUTSIDE_INDIA');
  return p;
}

export function kmBetween(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Only these three shapes are accepted, so a caller can never choose the provider URL or its options.
export function parseGeoRequest(body: unknown): GeoRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('INVALID_INPUT');
  const b = body as Record<string, unknown>;
  const only = (field: string) => { if (Object.keys(b).sort().join() !== [field, 'op'].sort().join()) throw new Error('INVALID_INPUT'); };
  if (b.op === 'autocomplete') {
    only('text');
    if (typeof b.text !== 'string' || b.text.length > 120) throw new Error('INVALID_INPUT');
    const t = b.text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    if (t.length < 3 || t.length > 100 || /\p{Cc}/u.test(t) || !/[\p{L}\p{N}]/u.test(t)) throw new Error('INVALID_INPUT');
    return { op: 'autocomplete', request: { t }, credits: 1 };
  }
  if (b.op === 'reverse') {
    only('point');
    return { op: 'reverse', request: { p: point(b.point, 4) }, credits: 1 }; // about 10 metres
  }
  if (b.op === 'route') {
    only('waypoints');
    if (!Array.isArray(b.waypoints) || b.waypoints.length < 2 || b.waypoints.length > 5) throw new Error('INVALID_INPUT');
    const w = b.waypoints.map((p) => point(p, 5));
    let credits = 0;
    for (let i = 1; i < w.length; i++) {
      const km = kmBetween(w[i - 1], w[i]);
      if (km < 0.01) throw new Error('INVALID_INPUT');
      credits += Math.max(1, Math.ceil(km * 1.3 / 500)); // estimate: roads are longer than the straight line
    }
    return { op: 'route', request: { w }, credits };
  }
  throw new Error('INVALID_INPUT');
}

export function providerUrl(req: GeoRequest, key: string) {
  const url = new URL('https://api.geoapify.com');
  if (req.op === 'autocomplete') {
    url.pathname = '/v1/geocode/autocomplete';
    url.searchParams.set('text', req.request.t);
    url.searchParams.set('filter', 'countrycode:in');
    url.searchParams.set('limit', '8');
  } else if (req.op === 'reverse') {
    url.pathname = '/v1/geocode/reverse';
    url.searchParams.set('lat', String(req.request.p[0]));
    url.searchParams.set('lon', String(req.request.p[1]));
  } else {
    url.pathname = '/v1/routing';
    url.searchParams.set('waypoints', req.request.w.map((p) => p.join(',')).join('|'));
    url.searchParams.set('mode', 'drive');
  }
  url.searchParams.set('apiKey', key);
  return url;
}

// deno-lint-ignore no-explicit-any
// Rides open state by state, so the name has to be today's. Some places still carry an old one.
const OLD_STATES: Record<string, string> = {
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu', 'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'orissa': 'Odisha', 'pondicherry': 'Puducherry', 'uttaranchal': 'Uttarakhand', 'national capital territory of delhi': 'Delhi',
};
function stateToday(p: { state?: string; postcode?: string; city?: string }) {
  if (!p.state) return null;
  // Telangana left Andhra Pradesh in 2014. Its PIN codes are 500 to 509.
  if (p.state === 'Andhra Pradesh' && (/^50\d/.test(p.postcode ?? '') || (!p.postcode && p.city === 'Hyderabad'))) return 'Telangana';
  return OLD_STATES[p.state.toLowerCase()] ?? p.state;
}

export function normalizePlace(feature: any) {
  const p = feature?.properties ?? {};
  const coords = feature?.geometry?.coordinates ?? [];
  const lat = Number(p.lat ?? coords[1]);
  const lon = Number(p.lon ?? coords[0]);
  return {
    displayName: p.name || p.address_line1 || p.formatted || '',
    formattedAddress: p.formatted || [p.address_line1, p.address_line2].filter(Boolean).join(', '),
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
    city: p.city || p.town || p.village || null,
    district: p.county || p.state_district || null,
    state: stateToday(p),
    postcode: p.postcode || null,
    countryCode: p.country_code || 'in',
    placeId: p.place_id || null,
    source: 'geoapify',
  };
}

// Drops points that lie within `tolerance` degrees of the line (Douglas-Peucker, without recursion).
export function simplifyLine(line: Point[], tolerance: number): Point[] {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ay, ax] = line[a], dy = line[b][0] - ay, dx = line[b][1] - ax, len2 = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const py = line[i][0] - ay, px = line[i][1] - ax;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (far > tolerance * tolerance) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

// deno-lint-ignore no-explicit-any
export function compactAnswer(op: GeoRequest['op'], data: any): { results: unknown[] } | { route: Record<string, unknown> } | null {
  const features = Array.isArray(data?.features) ? data.features : [];
  if (op === 'route') {
    const f = features[0];
    const parts = f?.geometry?.type === 'MultiLineString' ? f.geometry.coordinates.flat() : f?.geometry?.coordinates;
    const distanceMeters = Math.round(Number(f?.properties?.distance));
    const durationSeconds = Math.round(Number(f?.properties?.time));
    if (!Array.isArray(parts) || parts.length < 2 || !(distanceMeters > 0) || !(durationSeconds > 0)) return null;
    const full: Point[] = parts.map(([lon, lat]: number[]) => [round(lat, 5), round(lon, 5)]);
    let tolerance = 0.00005, coordinates = simplifyLine(full, tolerance); // starts at about 5 metres
    while (coordinates.length > MAX_POINTS) coordinates = simplifyLine(coordinates, tolerance *= 2);
    return { route: { distanceMeters, durationSeconds, coordinates } };
  }
  const seen = new Set();
  const results = features.map(normalizePlace).filter((p: ReturnType<typeof normalizePlace>) => {
    const id = p.placeId || p.formattedAddress;
    if (!id || seen.has(id) || p.latitude === null || p.longitude === null) return false;
    seen.add(id);
    return true;
  });
  return { results: op === 'reverse' ? results.slice(0, 1) : results };
}

const ORIGINS = [NETLIFY_SITE, 'http://localhost:5173'];
// Whole-string comparison: a lookalike such as yatrasetu-travels.netlify.app.example.com does not pass.
export const originAllowed = (origin: string | null, extra = '') =>
  Boolean(origin) && [...ORIGINS, ...extra.split(',').map((s) => s.trim()).filter(Boolean)].includes(origin!);

// The visitor's network. An IPv6 customer usually owns a whole /64, so count that as one.
export function networkOf(ip: string) {
  const clean = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  if (!clean.includes(':')) return clean;
  const [head, tail = ''] = clean.split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const full = clean.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return full.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
