import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { json, period, redis, proxyRailRequest } from '../_shared/railradarProxy.ts';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const bearer = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!bearer) return json({ error: 'AUTH_REQUIRED' }, 401);
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: 'Bearer ' + bearer } },
  });
  const { data: auth, error: authError } = await client.auth.getUser(bearer);
  if (authError || !auth.user?.email_confirmed_at) return json({ error: 'AUTH_REQUIRED' }, 401);
  const { data: role, error: roleError } = await client.from('user_roles')
    .select('role').eq('user_id', auth.user.id).single();
  if (roleError || !['customer', 'admin'].includes(role?.role)) return json({ error: 'FORBIDDEN' }, 403);

  let body;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return json({ error: 'INVALID_INPUT' }, 400);
    body = JSON.parse(raw);
  } catch { return json({ error: 'INVALID_INPUT' }, 400); }
  if (!body || typeof body.operation !== 'string' || (body.params && (typeof body.params !== 'object' || Array.isArray(body.params)))) {
    return json({ error: 'INVALID_INPUT' }, 400);
  }
  const p = period();
  if (body.operation === 'usage') {
    if (role.role !== 'admin') return json({ error: 'FORBIDDEN' }, 403);
    try {
      const [count, remaining] = await Promise.all([redis(['GET', p.monthly]), redis(['GET', p.remaining])]);
      return json({ data: { configured: Boolean(Deno.env.get('RAILRADAR_API_KEY')), month: p.month, estimatedRequests: Number(count || 0), monthlyLimit: 500, minuteLimit: 30, providerRemaining: remaining == null ? null : Number(remaining) } });
    } catch { return json({ error: 'CACHE_UNAVAILABLE' }, 503); }
  }
  return await proxyRailRequest(body);
}));
