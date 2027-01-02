import { withCors } from '../_shared/cors.ts';
import { json, proxyRailRequest } from '../_shared/railradarProxy.ts';
import { stationFinder } from '../_shared/stations.ts';

const findStations = stationFinder(() => proxyRailRequest({ operation: 'all_stations' }, true, true));

// Anonymous access is limited to public train search, live status and the names of stations.
// Redis applies shared provider limits and a separate public fetch budget.
Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 1024) return json({ error: 'INVALID_INPUT' }, 400);
    body = JSON.parse(raw);
  } catch { return json({ error: 'INVALID_INPUT' }, 400); }
  if (!body || !['search', 'live', 'stations'].includes(body.operation) ||
      !body.params || typeof body.params !== 'object' || Array.isArray(body.params)) {
    return json({ error: 'INVALID_INPUT' }, 400);
  }
  if (body.operation === 'stations') {
    try {
      const { status, body: answer } = await findStations(body.params.query);
      return json(answer, status);
    } catch { return json({ error: 'UPSTREAM_UNAVAILABLE' }, 503); }
  }
  return await proxyRailRequest({ operation: body.operation, params: body.params }, true);
}));
