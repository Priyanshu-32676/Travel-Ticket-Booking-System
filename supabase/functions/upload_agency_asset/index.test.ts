import { assertEquals, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// Runs the real function against a stand-in for Supabase.
for (const [k, v] of Object.entries({ SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' })) Deno.env.set(k, v);
let superAdmin = true; let state = 'ok'; let calls: string[] = [];
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  await req.arrayBuffer();
  const { pathname } = new URL(req.url);
  calls.push(`${req.method} ${pathname}`);
  const body = pathname === '/auth/v1/user' ? { id: 'u1', email_confirmed_at: '2026-01-01' } : pathname.endsWith('/my_staff_session') ? state
    : pathname.endsWith('/ride_reviewers') ? (superAdmin ? [{ user_id: 'u1' }] : []) : pathname.startsWith('/storage/') ? { Id: 'x', Key: 'x' } : { logo_path: 'x' };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
let handler: (req: Request) => Promise<Response>;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('./index.ts');

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function send(type: string, size = 200, head = PNG) {
  calls = [];
  const bytes = new Uint8Array(size); bytes.set(head); bytes.set(new TextEncoder().encode('IEND'), size - 8); // a finished PNG
  const form = new FormData(); form.append('asset_type', type); form.append('file', new File([bytes], 'a.png', { type: 'image/png' }));
  return handler(new Request('http://fn.test', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: form }));
}
const stored = () => calls.filter((c) => c.includes('/storage/'));
const opts = { sanitizeOps: false, sanitizeResources: false };

Deno.test('a Super Admin stores a campaign picture in its own public place', opts, async () => {
  superAdmin = true;
  const res = await send('campaign');
  assertEquals(res.status, 200);
  assertMatch((await res.json()).path, /^campaign\/[0-9a-f-]{36}\.png$/);
  assertEquals(stored().length, 1);
  assertMatch(stored()[0], /\/campaign-images\/campaign\//);
  assertEquals(calls.some((c) => c.includes('finalize_agency_asset')), false);
});
Deno.test('another administrator, or somebody who is not staff, stores no campaign picture', opts, async () => {
  superAdmin = false;
  assertEquals((await send('campaign')).status, 403);
  assertEquals(stored(), []);
  superAdmin = true; state = 'not_staff';
  assertEquals((await send('campaign')).status, 403);
  assertEquals(stored(), []);
  state = 'ok';
});
Deno.test('kind, size and content are checked: 1 MB for a campaign, 5 MB for the logo', opts, async () => {
  assertEquals((await send('campaign', 1024 * 1024 + 1)).status, 400);
  assertEquals((await send('logo', 5 * 1024 * 1024 + 1)).status, 400);
  assertEquals((await send('logo', 1024 * 1024 + 1)).status, 200);
  for (const kind of ['payment_qr', 'other', '', '__proto__', 'toString']) assertEquals((await send(kind)).status, 400, kind);
  assertEquals((await send('campaign', 200, [...new TextEncoder().encode('<svg onload=')])).status, 400);
});
