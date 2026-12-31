// Runs the real handler with a stand-in for Supabase.
for (const [k, v] of Object.entries({ SUPABASE_URL: 'https://project.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' })) Deno.env.set(k, v);
let handler: (r: Request) => Promise<Response>;
Object.defineProperty(Deno, 'serve', { value: (h: typeof handler) => { handler = h; } });
let signedIn = true, refuse: Record<string, string> = {}, calls: { path: string; method: string; key: string; body: string }[] = [];
globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
  calls.push({ path, method: init?.method ?? 'GET', key: new Headers(init?.headers).get('apikey') ?? '', body: typeof init?.body === 'string' ? init.body : '' });
  if (path === '/auth/v1/user') return signedIn ? Response.json({ id: 'user-1', aud: 'authenticated' }) : Response.json({ message: 'no' }, { status: 401 });
  const name = path.split('/rpc/')[1];
  if (name && refuse[name]) return Response.json({ message: refuse[name], code: 'P0001' }, { status: 400 });
  if (name === 'open_ride_evidence') return Response.json('r/file.pdf');
  if (name) return Response.json({ id: 'e1' });
  if (path.includes('/object/sign/')) return Response.json({ signedURL: '/object/sign/ridemate-evidence/r/file.pdf?token=t' });
  if (path.includes('/storage/v1/object')) return Response.json({ Key: 'k', Id: 'i' });
  throw new Error(`Unexpected request ${path}`);
};
await import('./index.ts');
const ID = '11111111-1111-4111-8111-111111111111';
const PDF = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF';
const ask = async (body: BodyInit, json = false) => {
  calls = [];
  const res = await handler(new Request('https://x/ridemate_evidence', { method: 'POST', headers: { Authorization: 'Bearer t', ...(json ? { 'Content-Type': 'application/json' } : {}) }, body }));
  return { status: res.status, body: await res.json() };
};
const form = (content: BlobPart, report = ID) => { const f = new FormData(); f.set('report_id', report); f.set('file', new File([content], 'x.jpg', { type: 'image/jpeg' })); return f; };
const equal = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
const stored = () => calls.filter((c) => c.path.includes('/storage/v1/object') && c.method === 'POST').length;
const test = (name: string, fn: () => Promise<void>) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

test('stores a file only for the person who complained, by its real type', async () => {
  signedIn = true; refuse = {};
  const ok = await ask(form(PDF));
  equal([ok.status, ok.body.id, stored()], [201, 'e1', 1]);
  const save = calls.find((c) => c.path.endsWith('save_ride_evidence'))!;
  equal([save.key, JSON.parse(save.body).p_user, JSON.parse(save.body).p_mime], ['service', 'user-1', 'application/pdf']);
  equal(calls.find((c) => c.path.endsWith('check_ride_evidence'))!.key, 'anon');

  refuse = { check_ride_evidence: 'NOT_FOUND: Complaint not found' };
  equal([(await ask(form(PDF))).status, stored()], [400, 0]);
});
test('refuses strangers, unknown types, active PDFs and files that are too large', async () => {
  refuse = {}; signedIn = false;
  equal([(await ask(form(PDF))).status, stored()], [401, 0]);
  signedIn = true;
  for (const bad of ['<html><script>x</script>', '%PDF-1.4 /OpenAction 3 0 R', new Uint8Array(5 * 1024 * 1024 + 1)]) equal([(await ask(form(bad))).status, stored()], [400, 0]);
  equal([(await ask(form(PDF, 'x'))).status, calls.filter((c) => c.path.includes('/rpc/')).length], [400, 0]);
});
test('removes the file again when the record cannot be saved', async () => {
  refuse = { save_ride_evidence: 'LIMIT_REACHED: You can add five files' };
  const r = await ask(form(PDF));
  equal([r.status, r.body.error, calls.some((c) => c.method === 'DELETE')], [400, 'You can add five files', true]);
});
test('gives only a reviewer a link', async () => {
  refuse = {};
  const ok = await ask(JSON.stringify({ evidence_id: ID }), true);
  equal([ok.status, ok.body.signed_url.includes('/object/sign/'), calls.find((c) => c.path.endsWith('open_ride_evidence'))!.key], [200, true, 'anon']);
  refuse = { open_ride_evidence: 'FORBIDDEN: Not permitted' };
  const no = await ask(JSON.stringify({ evidence_id: ID }), true);
  equal([no.status, calls.some((c) => c.path.includes('/object/sign/'))], [403, false]);
});
