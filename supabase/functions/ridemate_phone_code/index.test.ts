import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

for (const [k, v] of Object.entries({ SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' })) Deno.env.set(k, v);
let handler: (req: Request) => Promise<Response>;
const realServe = Deno.serve;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('./index.ts');
// deno-lint-ignore no-explicit-any
(Deno as any).serve = realServe;

async function run(body: unknown, { ready = true, signedIn = true, answer = { type: 'success' } as unknown } = {}) {
  for (const name of ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID']) if (ready) Deno.env.set(name, 'x'); else Deno.env.delete(name);
  const calls: Array<{ url: string; body: string }> = [], real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init); calls.push({ url: req.url, body: await req.text() });
    if (req.url.includes('/auth/v1/user')) return signedIn ? Response.json({ id: 'u1' }) : Response.json({}, { status: 401 });
    if (req.url.includes('start_ride_phone_code')) return Response.json({ phone: '9876543210', code: '123456' });
    return Response.json(answer);
  };
  try {
    const res = await handler(new Request('http://fn.test', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(body) }));
    return { status: res.status, data: await res.json(), calls };
  } finally { globalThis.fetch = real; }
}
Deno.test('without a provider no code is made and nothing is sent', async () => {
  const { status, data, calls } = await run({}, { ready: false });
  assertEquals([status, data.error, calls.length], [503, 'SMS_NOT_SET_UP', 1]);
  assertEquals((await run({ check: true }, { ready: false })).data, { ready: false, missing: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] });
});
Deno.test('sends the code to the number in the profile and never returns it', async () => {
  const { data, calls } = await run({ phone: '9999999999' });
  assertEquals(data, { sent: true, ends_with: '3210' });
  assertEquals(JSON.parse(calls.at(-1)!.body).recipients, [{ mobiles: '919876543210', code: '123456' }]);
  assertEquals((await run({}, { answer: { type: 'error' } })).status, 502);
  assertEquals((await run({}, { signedIn: false })).status, 401);
});
