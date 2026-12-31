import { kmBetween, networkOf, originAllowed, parseGeoRequest, type Point, simplifyLine } from './geo.ts';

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
  equal(parseGeoRequest({ op: 'route', waypoints: [[28.6139, 77.209], [13.0827, 80.2707]] }).credits, 1);
  for (const bad of [null, [], 'x', {}, { op: 'tiles' }, { op: '__proto__' }, { op: 'autocomplete', text: 'ab' }, { op: 'autocomplete', text: '...' },
    { op: 'autocomplete', text: 'a'.repeat(101) }, { op: 'autocomplete', text: 'delhi', url: 'https://example.com' }, { op: 'autocomplete', text: 5 },
    { op: 'reverse', point: ['16.5', 80.6] }, { op: 'reverse', point: [NaN, 80] }, { op: 'route', waypoints: [VJA] }, { op: 'route', waypoints: [VJA, VJA] },
    { op: 'route', waypoints: Array(6).fill(VJA) }]) refuses(bad);
  refuses({ op: 'reverse', point: [51.5, -0.12] }, 'OUTSIDE_INDIA');
});

Deno.test('compares the whole origin', () => {
  for (const o of ['https://yatrasetu-travels.netlify.app', 'https://yaarido.in', 'https://www.yaarido.in']) equal(originAllowed(o), true);
  for (const o of [null, '', 'null', 'http://yatrasetu-travels.netlify.app', 'https://yatrasetu-travels.netlify.app.evil.com', 'https://yatrasetu-travelsXnetlify.app',
    'https://evil.com/https://yatrasetu-travels.netlify.app', 'https://deploy-preview-1--yatrasetu-travels.netlify.app']) equal(originAllowed(o), false);
  for (const o of ['http://yaarido.in', 'https://yaarido.in.evil.com', 'https://evilyaarido.in']) equal(originAllowed(o), false);
  equal(originAllowed('https://staging.example.com', 'https://staging.example.com, https://b.example.com'), true);
});

Deno.test('counts an IPv6 customer as one network', () => {
  equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:1:2:bbbb:cccc:dddd:eeee'));
  equal(networkOf('::ffff:203.0.113.9'), '203.0.113.9');
});
