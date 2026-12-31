import { compactAnswer, kmBetween, networkOf, originAllowed, parseGeoRequest, type Point, providerUrl, simplifyLine, normalizePlace } from './geo.ts';

const equal = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
const refuses = (body: unknown, code = 'INVALID_INPUT') => {
  try { parseGeoRequest(body); } catch (e) { return equal((e as Error).message, code); }
  throw new Error(`Accepted ${JSON.stringify(body)}`);
};
const VJA: Point = [16.5062, 80.648], HYD: Point = [17.385, 78.4867];

Deno.test('accepts only the three known requests, inside India', () => {
  equal(parseGeoRequest({ op: 'autocomplete', text: '  Vijaya   WADA ' }).request, { t: 'vijaya wada' });
  equal(parseGeoRequest({ op: 'autocomplete', text: 'विजयवाड़ा' }).credits, 1);
  equal(parseGeoRequest({ op: 'reverse', point: [16.506212, 80.648049] }).request, { p: [16.5062, 80.648] });
  equal(parseGeoRequest({ op: 'route', waypoints: [VJA, HYD] }).credits, 1);
  equal(parseGeoRequest({ op: 'route', waypoints: [[28.6139, 77.209], [13.0827, 80.2707]] }).credits, 5);
  for (const bad of [null, [], 'x', {}, { op: 'tiles' }, { op: '__proto__' }, { op: 'autocomplete', text: 'ab' }, { op: 'autocomplete', text: '...' },
    { op: 'autocomplete', text: 'a'.repeat(101) }, { op: 'autocomplete', text: 'delhi', url: 'https://example.com' }, { op: 'autocomplete', text: 5 },
    { op: 'reverse', point: ['16.5', 80.6] }, { op: 'reverse', point: [NaN, 80] }, { op: 'route', waypoints: [VJA] }, { op: 'route', waypoints: [VJA, VJA] },
    { op: 'route', waypoints: Array(6).fill(VJA) }]) refuses(bad);
  refuses({ op: 'reverse', point: [51.5, -0.12] }, 'OUTSIDE_INDIA');
});

Deno.test('a search text cannot change the provider address or its options', () => {
  const url = providerUrl(parseGeoRequest({ op: 'autocomplete', text: 'delhi&apikey=x&filter=none#/../v1/x' }), 'KEY');
  equal([url.origin, url.pathname, url.searchParams.get('filter'), url.searchParams.getAll('apiKey')], ['https://api.geoapify.com', '/v1/geocode/autocomplete', 'countrycode:in', ['KEY']]);
});

Deno.test('compares the whole origin', () => {
  equal(originAllowed('https://yatrasetu-travels.netlify.app'), true);
  for (const o of [null, '', 'null', 'http://yatrasetu-travels.netlify.app', 'https://yatrasetu-travels.netlify.app.evil.com', 'https://yatrasetu-travelsXnetlify.app',
    'https://evil.com/https://yatrasetu-travels.netlify.app', 'https://deploy-preview-1--yatrasetu-travels.netlify.app']) equal(originAllowed(o), false);
  equal(originAllowed('https://staging.example.com', 'https://staging.example.com, https://b.example.com'), true);
});

Deno.test('counts an IPv6 customer as one network', () => {
  equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:1:2:bbbb:cccc:dddd:eeee'));
  equal(networkOf('::ffff:203.0.113.9'), '203.0.113.9');
});

Deno.test('keeps the shape and the ends of a long road, below the stored limit', () => {
  const road = Array.from({ length: 60000 }, (_, i): [number, number] => [77 + i / 10000, 28 - i / 5000 + Math.sin(i / 7) / 50]);
  const out = compactAnswer('route', { features: [{ geometry: { type: 'MultiLineString', coordinates: [road.slice(0, 30000), road.slice(30000)] }, properties: { distance: 2219917.4, time: 103735.2 } }] }) as { route: { coordinates: Point[]; distanceMeters: number; durationSeconds: number } };
  equal([out.route.distanceMeters, out.route.durationSeconds], [2219917, 103735]);
  const c = out.route.coordinates;
  if (c.length > 4000 || c.length < 100) throw new Error(`${c.length} points`);
  equal([c[0], c[c.length - 1]], [[28, 77], [Number(road[59999][1].toFixed(5)), Number(road[59999][0].toFixed(5))]]);
  equal(simplifyLine([[0, 0], [0, 1], [0, 2], [1, 2]], 0.001), [[0, 0], [0, 2], [1, 2]]);
});

Deno.test('returns places once and nothing when there is no road', () => {
  const f = { properties: { place_id: 'a', name: 'KL University', formatted: 'KL University, AP', lat: 16.44, lon: 80.62, state: 'Andhra Pradesh' } };
  equal((compactAnswer('autocomplete', { features: [f, f, { properties: {} }] }) as { results: unknown[] }).results.length, 1);
  equal(compactAnswer('route', { features: [] }), null);
  equal(Math.round(kmBetween(VJA, HYD) / 10), 25);
});

Deno.test('gives every place the state it belongs to today', () => {
  const state = (properties: Record<string, string>) => normalizePlace({ properties }).state;
  equal(state({ state: 'Andhra Pradesh', postcode: '500095' }), 'Telangana');
  equal(state({ state: 'Andhra Pradesh', city: 'Hyderabad' }), 'Telangana');
  equal(state({ state: 'Andhra Pradesh', postcode: '518001', city: 'Kurnool' }), 'Andhra Pradesh');
  equal(state({ state: 'Dadra and Nagar Haveli', postcode: '396230' }), 'Dadra and Nagar Haveli and Daman and Diu');
  equal(state({ state: 'Kerala' }), 'Kerala');
  equal(state({}), null);
});
