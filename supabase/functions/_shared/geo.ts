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
    for (let i = 1; i < w.length; i++) {
      const km = kmBetween(w[i - 1], w[i]);
      if (km < 0.01) throw new Error('INVALID_INPUT');
    }
    return { op: 'route', request: { w }, credits: 1 };
  }
  throw new Error('INVALID_INPUT');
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

// yaarido.in belongs to the owner. It stands here before it is switched on, so that the place search works from the first minute.
const ORIGINS = ['https://yatrasetu-travels.netlify.app', 'https://yaarido.in', 'https://www.yaarido.in', 'http://localhost:5173'];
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
