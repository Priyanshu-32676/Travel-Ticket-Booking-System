// Runs the real handler with stand-ins for Supabase and Ola Maps.
const env: Record<string, string> = { SUPABASE_URL: 'https://project.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', OLA_MAPS_API_KEY: 'SECRETKEY' };
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
let handler: (r: Request) => Promise<Response>;
Object.defineProperty(Deno, 'serve', { value: (h: typeof handler) => { handler = h; } });
let turn: unknown, provider: () => Response, calls: { url: string; body: string }[] = [];
globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const parsed = new URL(url);
  calls.push({ url, body: String(init?.body ?? '') });
  if (parsed.hostname === 'api.olamaps.io') return provider();
  if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user-1', aud: 'authenticated' });
  if (url.endsWith('/rpc/geo_begin')) return turn ? Response.json(turn) : Response.json({ message: 'down' }, { status: 500 });
  if (url.endsWith('/rpc/geo_finish')) return Response.json({});
  throw new Error('Unexpected request');
};
await import('./index.ts');
const SITE = 'https://yatrasetu-travels.netlify.app';
async function ask(body: unknown, headers: Record<string, string> = { Origin: SITE }, method = 'POST') {
  calls = [];
  const res = await handler(new Request('https://x/ridemate_geo', { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined }));
  const text = await res.text();
  if (text.includes('SECRETKEY')) throw new Error('The key was sent to the browser');
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}
const equal = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
const search = { op: 'autocomplete', text: 'Vijayawada' };
const asked = (part: string) => calls.filter((c) => c.url.includes(part));

Deno.test({ name: 'is not a public proxy', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  turn = { state: 'fetch' };
  for (const h of [{}, { Origin: 'https://evil.com' }, { Origin: SITE + '.evil.com' }]) {
    const r = await ask(search, h as Record<string, string>);
    equal([r.status, r.headers.get('access-control-allow-origin'), calls.length], [403, null, 0]);
  }
  equal((await ask(null, { Origin: SITE }, 'GET')).status, 405);
  equal([(await ask({ op: 'autocomplete', text: 'x'.repeat(3000) })).status, calls.length], [400, 0]);
  equal([(await ask({ url: 'https://example.com' })).status, calls.length], [400, 0]);
  const pre = await ask(null, { Origin: SITE }, 'OPTIONS');
  equal([pre.status, pre.headers.get('access-control-allow-origin')], [204, SITE]);
} });

Deno.test({ name: 'asks Ola Maps only when the limits allow it', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  provider = () => Response.json({ status: 'ok', predictions: [{ place_id: 'a', description: 'Vijayawada, India', structured_formatting: { main_text: 'Vijayawada' }, geometry: { location: { lat: 16.5, lng: 80.6 } } }] });
  turn = { state: 'fetch' };
  let r = await ask(search);
  equal([r.status, r.body.results[0].displayName, asked('api.olamaps').length], [200, 'Vijayawada', 1]);
  turn = { state: 'hit', payload: { results: [] } };
  r = await ask(search);
  equal([r.status, asked('api.olamaps').length], [200, 0]);
  turn = { state: 'limited', retry_after: 12 };
  r = await ask(search);
  equal([r.status, r.body.error, r.headers.get('retry-after'), asked('api.olamaps').length], [429, 'RATE_LIMITED', '12', 0]);
  turn = { state: 'quota' };
  r = await ask(search);
  equal([r.status, r.body.error, asked('api.olamaps').length], [503, 'QUOTA_REACHED', 0]);
  turn = null; // the database is down
  r = await ask(search);
  equal([r.status, r.body.error, asked('api.olamaps').length], [503, 'SERVICE_UNAVAILABLE', 0]);
} });

Deno.test({ name: 'asks for each part of a ride with stops, and counts every call', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  turn = { state: 'fetch' };
  const way = { status: 'SUCCESS', routes: [{ legs: [{ distance: 1000, duration: 60 }], overview_polyline: '_p~iF~ps|U_ulLnnqC' }] };
  provider = () => Response.json(way);
  const ride = { op: 'route', waypoints: [[16.5, 80.6], [17, 79], [17.3, 78.4]] };
  let r = await ask(ride);
  equal([r.status, r.body.route.distanceMeters, asked('api.olamaps').length, JSON.parse(asked('geo_begin')[0].body).p_credits], [200, 2000, 2, 2]);
  let n = 0;
  provider = () => (n++ ? new Response('no', { status: 400 }) : Response.json(way));
  r = await ask(ride);
  equal([r.status, r.body.error], [404, 'NO_ROUTE']); // never half a route
} });

Deno.test({ name: 'counts by member, and by the address the gateway added', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  turn = { state: 'hit', payload: {} };
  const visitor = async (xff: string, extra = {}) => { await ask(search, { Origin: SITE, 'x-forwarded-for': xff, ...extra }); return JSON.parse(asked('geo_begin')[0].body); };
  const a = await visitor('1.1.1.1, 203.0.113.9'), b = await visitor('2.2.2.2, 203.0.113.9'), c = await visitor('203.0.113.10');
  equal([a.p_visitor === b.p_visitor, a.p_visitor === c.p_visitor, a.p_user_id, JSON.stringify(a).includes('203.0')], [true, false, null, false]);
  equal((await visitor('203.0.113.9', { Authorization: 'Bearer a.b.c' })).p_user_id, 'user-1');
  equal((await visitor('203.0.113.9', { Authorization: 'Bearer sb_publishable_x' })).p_user_id, null);
} });

Deno.test({ name: 'hides provider errors', sanitizeOps: false, sanitizeResources: false, fn: async () => {
  turn = { state: 'fetch' };
  const logged: string[] = []; console.error = (...x: unknown[]) => { logged.push(x.join(' ')); };
  provider = () => Response.json({ message: 'Invalid apiKey SECRETKEY' }, { status: 401 });
  equal((await ask(search)).body, { error: 'PROVIDER_UNAVAILABLE' });
  provider = () => new Response('slow down', { status: 429 });
  equal((await ask(search)).body, { error: 'QUOTA_REACHED' });
  provider = () => Response.json({ message: 'no path' }, { status: 400 });
  equal((await ask({ op: 'route', waypoints: [[16.5, 80.6], [17.3, 78.4]] })).body, { error: 'NO_ROUTE' });
  if (/SECRETKEY|vijayawada/i.test(logged.join())) throw new Error('A log line has private data');
} });
