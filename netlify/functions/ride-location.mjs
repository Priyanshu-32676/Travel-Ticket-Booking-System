export const config = {
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip'], windowSize: 60, windowLimit: 30 },
};

const validPoint = p => Array.isArray(p) && p.length === 2 &&
  p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

export default async function handler(request) {
  const fail = status => new Response(null, { status });
  if (request.method !== 'POST') return fail(405);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail(415);
  const body = await request.text();
  if (body.length > 2048) return fail(413);
  let input;
  try { input = JSON.parse(body); } catch { return fail(400); }
  const { action, text, points } = input ?? {};
  let path, params;
  if (action === 'autocomplete' && typeof text === 'string' && text.trim().length >= 3 && text.length <= 160) {
    path = 'geocode/autocomplete';
    params = { text: text.trim(), filter: 'countrycode:in', limit: '8' };
  } else if (action === 'reverse' && validPoint(points)) {
    path = 'geocode/reverse';
    params = { lat: points[0], lon: points[1] };
  } else if (action === 'route' && Array.isArray(points) && points.length >= 2 && points.length <= 12 && points.every(validPoint)) {
    path = 'routing';
    params = { waypoints: points.map(p => p.join(',')).join('|'), mode: 'drive' };
  } else return fail(400);

  const key = process.env.GEOAPIFY_API_KEY?.trim() || process.env.VITE_GEOAPIFY_API_KEY?.trim();
  if (!key) return fail(503);
  try {
    const query = new URLSearchParams({ ...params, apiKey: key });
    const result = await fetch('https://api.geoapify.com/v1/' + path + '?' + query, {
      redirect: 'error', signal: AbortSignal.timeout(8500),
    });
    if (!result.ok) return fail([401,403,429].includes(result.status) ? result.status : 502);
    const { features } = await result.json();
    if (!Array.isArray(features)) return fail(502);
    return Response.json({ features }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return fail(502); }
}
