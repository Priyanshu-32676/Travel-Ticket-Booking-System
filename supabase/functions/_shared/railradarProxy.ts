import { finishScript, railRequest, requestHash, reserveScript } from './railradar.ts';

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

export async function redis(command: (string | number)[]) {
  const url = Deno.env.get('RAILRADAR_REDIS_REST_URL');
  const token = Deno.env.get('RAILRADAR_REDIS_REST_TOKEN');
  if (!url || !token || !url.startsWith('https://')) throw new Error('CACHE_UNAVAILABLE');
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error('CACHE_UNAVAILABLE');
  return result.result;
}

export function period() {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const minute = Math.floor(now.getTime() / 60000);
  // Hash tag keeps Lua keys in one Redis cluster slot.
  const prefix = '{railradar}:';
  return { month, monthly: prefix + 'month:' + month, minute: prefix + 'minute:' + minute,
    remaining: prefix + 'remaining:' + month, prefix };
}

export async function proxyRailRequest(body: { operation: string; params?: Record<string, unknown> }, publicAccess = false, internal = false) {
  if (body.operation === 'all_stations' && !internal) return json({ error: 'INVALID_INPUT' }, 400);
  const p = period();
  try {
    const apiKey = Deno.env.get('RAILRADAR_API_KEY');
    if (!apiKey) return json({ error: 'SERVICE_NOT_CONFIGURED' }, 503);
    let spec;
    try { spec = railRequest(body.operation, body.params || {}); }
    catch { return json({ error: 'INVALID_INPUT' }, 400); }
    // Keyed hash keeps PNRs and other query values out of Redis key names.
    const hash = await requestHash(apiKey + '|' + spec.path + '?' + spec.query);
    const cache = p.prefix + 'cache:' + hash, lock = p.prefix + 'lock:' + hash;
    const token = crypto.randomUUID();
    const keys = [cache, lock, p.monthly, p.minute, p.remaining];
    if (publicAccess) keys.push(p.prefix + 'public-month:' + p.month, p.prefix + 'public-minute:' + Math.floor(Date.now() / 60000));
    let reservation;
    for (let i = 0; i < 12; i++) {
      reservation = await redis(['EVAL', reserveScript, keys.length, ...keys, Date.now(), spec.ttl * 1000, token]);
      if (reservation[0] !== 'wait') break;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    const cached = reservation?.[1] ? JSON.parse(reservation[1]) : null;
    if (reservation[0] === 'hit') return json({ ...cached.payload, cached: true, stale: false });
    const staleAllowed = cached && !spec.sensitive && Date.now() - cached.at < (spec.ttl * 1000 + 3600000);
    if (reservation[0] !== 'fetch') {
      if (staleAllowed) return json({ ...cached.payload, cached: true, stale: true });
      return json({ error: reservation[0] === 'limit' ? 'QUOTA_LIMIT' : 'REQUEST_IN_PROGRESS' }, 429);
    }
    let payload = '', remaining = '';
    try {
      const url = 'https://api.railradar.in' + spec.path + (spec.query ? '?' + spec.query : '');
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + apiKey }, signal: AbortSignal.timeout(9000),
      });
      const header = response.headers.get('X-RateLimit-Remaining-Month');
      if (header && /^\d+$/.test(header)) remaining = header;
      const result = await response.json();
      if (!response.ok || result.success !== true) {
        if (staleAllowed && response.status >= 429) return json({ ...cached.payload, cached: true, stale: true });
        const providerCode = typeof result?.error === 'object' ? result.error?.code : '';
        const error = providerCode === 'LIVE_DATA_UNAVAILABLE' ? 'LIVE_DATA_UNAVAILABLE'
          : providerCode === 'HISTORICAL_NOT_INCLUDED' ? 'HISTORICAL_NOT_INCLUDED'
          : response.status === 401 ? 'UNAUTHORIZED' : response.status === 403 ? 'PROVIDER_FORBIDDEN'
          : response.status === 429 ? 'QUOTA_LIMIT' : response.status === 404 ? 'NOT_FOUND'
          : response.status === 422 ? 'TRAIN_NOT_RUNNING' : response.status === 400 ? 'INVALID_INPUT' : 'UPSTREAM_UNAVAILABLE';
        return json({ error }, response.status === 429 ? 429 : 502);
      }
      // Retain PNR responses only for the short deduplication window.
      payload = JSON.stringify({ at: Date.now(), payload: { data: result.data, meta: result.meta } });
      return json({ data: result.data, meta: result.meta, cached: false, stale: false });
    } catch {
      if (staleAllowed) return json({ ...cached.payload, cached: true, stale: true });
      return json({ error: 'UPSTREAM_UNAVAILABLE' }, 503);
    } finally {
      const retention = spec.sensitive ? spec.ttl : spec.ttl + 3600;
      await redis(['EVAL', finishScript, 3, cache, lock, p.remaining, token, payload, retention, remaining]).catch(() => {});
    }
  } catch {
    // Fail closed if Redis is down so traffic cannot exhaust the API quota.
    return json({ error: 'CACHE_UNAVAILABLE' }, 503);
  }
}
