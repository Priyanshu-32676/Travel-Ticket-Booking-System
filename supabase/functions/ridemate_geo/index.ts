import { clients } from '../_shared/razorpay.ts';
import { networkOf, originAllowed, parseGeoRequest } from '../_shared/geo.ts';
import { compactOlaAnswer, olaUrl, road } from '../_shared/olaMaps.ts';
import { liveAnswer, livePoints, liveUrl, parseLiveRequest } from '../_shared/liveRoute.ts';

// Address search, address lookup and road routes for RideMate. The Ola Maps key stays on the server.
// Signed-out visitors may use the map on the public RideMate page, with lower limits.
// All limits, caching and usage counts are in the database (geo_begin and geo_finish).
const users = new Map<string, { id: string; until: number }>();

async function hash(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Returns the user's id, or null for a visitor. An expired or invalid token counts as a visitor.
async function userId(req: Request) {
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || token.split('.').length !== 3) return null;
  const key = await hash(token);
  const known = users.get(key);
  if (known && known.until > Date.now()) return known.id;
  const { data } = await clients(req).user.auth.getUser(token);
  if (!data?.user) return null;
  if (users.size > 500) users.clear();
  users.set(key, { id: data.user.id, until: Date.now() + 5 * 60000 });
  return data.user.id;
}

// A new route for a ride under way, from the place the driver has shared. Everybody on the ride gets it through the database.
async function liveRoute(req: Request, live: { ride: string; reason: string }, visitor: string, key: string): Promise<[unknown, number]> {
  const { admin } = clients(req);
  const user = await userId(req);
  if (!user) return [{ error: 'NOT_SIGNED_IN' }, 401];
  const { data: go, error } = await admin.rpc('begin_live_route', { p_ride_id: live.ride, p_driver: user, p_reason: live.reason });
  if (error) { const code = /^[A-Z_]+/.exec(error.message)?.[0] ?? ''; return ['NOT_FOUND', 'INVALID_STATUS', 'FEATURE_DISABLED'].includes(code) ? [{ error: code }, 403] : [{ error: 'SERVICE_UNAVAILABLE' }, 503]; }
  if (go.state === 'wait') return [{ error: 'RATE_LIMITED', retry_after: go.retry_after }, 429];
  if (go.state !== 'go') return [{ error: 'NO_POSITION' }, 409];
  const points = livePoints(go.from, go.stops);
  if (points.length < 2) return [{ error: 'ARRIVED' }, 409];
  // The same daily and personal limits as every other question to the map service. The answer is never kept for others.
  const request = { live: live.ride, n: crypto.randomUUID() };
  const { data: turn, error: limits } = await admin.rpc('geo_begin', { p_op: 'route', p_request: request, p_user_id: user, p_visitor: visitor, p_credits: 1 });
  if (limits || !turn) throw new Error('LIMITS_UNAVAILABLE');
  if (turn.state !== 'fetch') return [{ error: turn.state === 'limited' ? 'RATE_LIMITED' : 'QUOTA_REACHED', retry_after: turn.retry_after }, turn.state === 'limited' ? 429 : 503];
  let status = 0, answer = null;
  try {
    const res = await fetch(liveUrl(points, key), { method: 'POST', headers: { 'X-Request-Id': crypto.randomUUID() }, signal: AbortSignal.timeout(9000), redirect: 'error' });
    status = res.status;
    if (res.ok) answer = liveAnswer(await res.json(), road, go);
    else await res.body?.cancel();
  } catch { answer = null; }
  if (!answer) {
    console.error('ridemate_geo live_route provider status', status);
    await admin.rpc('geo_finish', { p_op: 'route', p_request: request, p_payload: null, p_status: status });
    return [{ error: status === 200 || status === 400 ? 'NO_ROUTE' : 'PROVIDER_UNAVAILABLE' }, 503];
  }
  const { data: route, error: save } = await admin.rpc('finish_live_route', { p_ride_id: live.ride, p_reason: live.reason, p_route: answer });
  if (save) throw new Error('ROUTE_NOT_SAVED');
  return route ? [{ route }, 200] : [{ error: 'INVALID_STATUS' }, 409]; // the ride ended meanwhile
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const allowed = originAllowed(origin, Deno.env.get('GEO_EXTRA_ORIGINS'));
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = origin!;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (!allowed) return reply({ error: 'ORIGIN_NOT_ALLOWED' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply({ error: 'METHOD_NOT_ALLOWED' }, 405);

  let geo, live;
  try {
    const raw = await req.text();
    if (raw.length > 1024) throw new Error('INVALID_INPUT');
    const body = JSON.parse(raw);
    if (body?.op === 'live_route') live = parseLiveRequest(body); else geo = parseGeoRequest(body);
  } catch (e) {
    return reply({ error: (e as Error).message === 'OUTSIDE_INDIA' ? 'OUTSIDE_INDIA' : 'INVALID_INPUT' }, 400);
  }

  try {
    const key = Deno.env.get('OLA_MAPS_API_KEY');
    if (!key) return reply({ error: 'SERVICE_NOT_CONFIGURED' }, 503);
    const { admin } = clients(req);
    // The last entry is the one added by Supabase's own gateway; earlier ones can be invented by the caller.
    const ip = networkOf(req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',').pop() || 'unknown');
    // Changes every day, so stored counters cannot be used to follow a person.
    const visitor = (await hash([new Date().toISOString().slice(0, 10), ip, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')].join('|'))).slice(0, 32);
    if (!geo) {
      const [body, status] = await liveRoute(req, live!, visitor, key);
      return reply(body, status);
    }
    const user = await userId(req);

    const { data: turn, error } = await admin.rpc('geo_begin', {
      p_op: geo.op, p_request: geo.request, p_user_id: user, p_visitor: visitor, p_credits: geo.credits,
    });
    if (error || !turn) throw new Error('LIMITS_UNAVAILABLE');
    if (turn.state === 'hit' || turn.state === 'stale') return reply(turn.payload);
    if (turn.state === 'limited') { headers['Retry-After'] = String(turn.retry_after); return reply({ error: 'RATE_LIMITED', retry_after: turn.retry_after }, 429); }
    if (turn.state !== 'fetch') return reply({ error: 'QUOTA_REACHED' }, 503);

    let status = 0, payload = null;
    try {
      const res = await fetch(olaUrl(geo, key), { method: geo.op === 'route' ? 'POST' : 'GET',
        headers: { 'X-Request-Id': crypto.randomUUID() }, signal: AbortSignal.timeout(9000), redirect: 'error' });
      status = res.status;
      if (res.ok) payload = compactOlaAnswer(geo.op, await res.json());
      else await res.body?.cancel();
    } catch { payload = null; }
    // Never log the search text, the position or the key.
    if (!payload) console.error('ridemate_geo', geo.op, 'provider status', status);
    const { data: done, error: saveError } = await admin.rpc('geo_finish', { p_op: geo.op, p_request: geo.request, p_payload: payload, p_status: status });
    if (saveError) console.error('ridemate_geo could not save the answer', saveError.code);
    if (payload) return reply(payload);
    if (done?.payload) return reply(done.payload);
    if (geo.op === 'route' && (status === 200 || status === 400)) return reply({ error: 'NO_ROUTE' }, 404);
    return reply({ error: status === 429 ? 'QUOTA_REACHED' : 'PROVIDER_UNAVAILABLE' }, 503);
  } catch (e) {
    console.error('ridemate_geo', (e as Error).message);
    // Without working limits the provider must not be called.
    return reply({ error: 'SERVICE_UNAVAILABLE' }, 503);
  }
});
