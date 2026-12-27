import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { withCors } from './cors.ts';

Deno.test('withCors handles OPTIONS 204, adds CORS to 200/401, and catches exceptions', async () => {
  const handler = withCors(async (req) => {
    if (req.headers.get('x-throw') === '1') throw new Error('boom');
    if (!req.headers.get('Authorization')) {
      return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  const optRes = await handler(new Request('http://localhost', { method: 'OPTIONS' }));
  assertEquals(optRes.status, 204);
  assertEquals(optRes.headers.get('Access-Control-Allow-Origin'), '*');

  const unauthRes = await handler(new Request('http://localhost', { method: 'POST' }));
  assertEquals(unauthRes.status, 401);
  assertEquals(unauthRes.headers.get('Access-Control-Allow-Origin'), '*');

  const okRes = await handler(new Request('http://localhost', { method: 'POST', headers: { Authorization: 'Bearer x' } }));
  assertEquals(okRes.status, 200);
  assertEquals(okRes.headers.get('Access-Control-Allow-Origin'), '*');

  const errRes = await handler(new Request('http://localhost', { method: 'POST', headers: { 'x-throw': '1' } }));
  assertEquals(errRes.status, 500);
  assertEquals(errRes.headers.get('Access-Control-Allow-Origin'), '*');
});
