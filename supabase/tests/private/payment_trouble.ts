// A payment that fails, is tried again, gets lost in the browser, and is refunded: the real functions and the real database on this computer.
// Only Razorpay is a stand-in, because Sandbox keys are not there. No money, and no call leaves this computer.
//   deno run -A --import-map=supabase/functions/test_import_map.json supabase/tests/private/payment_trouble.ts   (after load.mjs has made its members)
import { DECLARATIONS, POLICY_VERSION } from '../../../src/content/ridemate/version.js';
const env = (k: string) => Deno.env.get(k)!;
const url = env('API_URL') ?? '', DB = env('DB_URL') ?? '';
for (const u of [url, DB]) if (!/(\/\/|@)(127\.0\.0\.1|localhost):\d+/.test(u)) throw new Error('Refusing to run: the private backend must be on this computer');
const SECRET = 'stand-in-secret';
for (const [k, v] of Object.entries({ SUPABASE_URL: url, SUPABASE_ANON_KEY: env('ANON_KEY'), SUPABASE_SERVICE_ROLE_KEY: env('SERVICE_ROLE_KEY'), EMAIL_SCHEDULER_SECRET: 'local', RIDEMATE_RAZORPAY_TEST_KEY_ID: 'rzp_test_standin', RIDEMATE_RAZORPAY_TEST_KEY_SECRET: SECRET, RIDEMATE_RAZORPAY_WEBHOOK_SECRET: 'hook' })) Deno.env.set(k, v);
type Handler = (req: Request) => Promise<Response>;
const load = async (name: string) => { let h: Handler; (Deno as unknown as { serve: (x: Handler) => void }).serve = (x) => { h = x; }; await import(`../../functions/${name}/index.ts`); return h!; };
const pay = await load('ridemate_payment'), sync = await load('sync_ridemate_payments'), hook = await load('ridemate_payment_webhook');

const sql = async (q: string) => {
  const p = new Deno.Command('psql', { args: [DB, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', q], stdout: 'piped', stderr: 'piped' });
  const { success, stdout, stderr } = await p.output();
  if (!success) throw new Error(new TextDecoder().decode(stderr));
  return new TextDecoder().decode(stdout).trim();
};
const same = (a: unknown, b: unknown, text: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error(`FAIL: ${text}\n  got ${JSON.stringify(a)}\n  not ${JSON.stringify(b)}`); Deno.exit(1); } };
const ok = (text: string) => console.log(`PASS: ${text}`);
const hmac = async (secret: string, text: string) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const token = async (sub: string) => {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 900 })}`;
  const hex = await hmac(env('JWT_SECRET'), body);
  return `${body}.${btoa(String.fromCharCode(...hex.match(/../g)!.map((x) => parseInt(x, 16)))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
};

// --- The stand-in for Razorpay
// deno-lint-ignore no-explicit-any
const orders: any[] = [], payments: any[] = [], refunds: any[] = []; let down = false;
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  if (req.url.startsWith(url)) return real(req);
  if (!req.url.startsWith('https://api.razorpay.com/v1/')) throw new Error(`Unexpected call to ${req.url}`);
  if (down) return new Response('{}', { status: 500 });
  const at = new URL(req.url), path = at.pathname.replace('/v1/', '');
  if (path === 'orders' && req.method === 'POST') { const o = { ...await req.json(), id: `order_S${Date.now()}${orders.length}` }; orders.push(o); return Response.json(o); }
  if (path === 'orders') return Response.json({ items: orders.filter((o) => o.receipt === at.searchParams.get('receipt')) });
  const [kind, id, part] = path.split('/');
  if (kind === 'orders') return Response.json({ items: payments.filter((p) => p.order_id === id) });
  if (part === 'refunds') return Response.json({ items: refunds.filter((r) => r.payment_id === id) });
  const p = payments.find((x) => x.id === id);
  return p ? Response.json(p) : new Response('{}', { status: 400 });
};
const tryPay = (order: string, status: string, amount: number) => { const p = { id: `pay_S${Date.now()}${payments.length}`, order_id: order, status, captured: status === 'captured', amount, currency: 'INR', method: 'upi', fee: 288, amount_refunded: 0, created_at: Math.floor(Date.now() / 1000) }; payments.push(p); return p; };

// --- A finished ride of two test members
const [ride, booking] = [crypto.randomUUID(), crypto.randomUUID()];
const DRIVER = '10ad0001-0000-4000-8000-000000000001', PASSENGER = '10ad0001-0000-4000-8000-000000004321';
await sql(`BEGIN; UPDATE public.ride_feature_flags SET payments_enabled = true, payment_mode = 'test', payment_timing = 'after'; INSERT INTO public.ride_payment_testers (user_id) VALUES ('${PASSENGER}') ON CONFLICT DO NOTHING;
  DELETE FROM public.ride_notifications WHERE user_id IN ('${DRIVER}', '${PASSENGER}') AND event_type ~ 'PAY|REFUND|PAID'; SET LOCAL session_replication_role = replica;
  INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, seats_offered, status, payment_mode, contribution_paise)
    VALUES ('${ride}', '${DRIVER}', '10ad0002-0000-4000-8000-000000000001', 'Start', 'Start', 16.5, 80.6, 'End', 'End', 17.2, 80.1, now() - interval '3 hours', now() - interval '1 hour', 2, 'COMPLETED', 'test', 10000);
  INSERT INTO public.ride_bookings (id, ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, status, idempotency_key, expires_at, completed_at, payment_timing, contribution_paise, platform_fee_paise, transaction_fee_paise)
    VALUES ('${booking}', '${ride}', '${PASSENGER}', 1, 'Start', 16.5, 80.6, 'End', 17.2, 80.1, 0, 1, 'COMPLETED', gen_random_uuid(), now(), now(), 'after', 10000, 2000, 200); COMMIT;`);
const mine = await token(PASSENGER), other = await token('10ad0001-0000-4000-8000-000000004322');
const ask = async (body: unknown, who = mine) => { const r = await pay(new Request('http://fn.local', { method: 'POST', headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, ...(await r.json()) }; };
const check = async () => { const r = await sync(new Request('http://fn.local', { method: 'POST', headers: { 'x-scheduler-secret': 'local' }, body: '{}' })); return { status: r.status, ...(await r.json()) }; };
const state = () => sql(`SELECT state FROM public.ride_payments WHERE booking_id = '${booking}'`);
const told = (who: string, what: string) => sql(`SELECT count(*) FROM public.ride_notifications WHERE user_id = '${who}' AND event_type = '${what}'`);

same((await ask({ action: 'create', id: booking })).error, 'POLICY_REQUIRED', 'the payment rules are confirmed first');
const accepted = await fetch(`${url}/rest/v1/rpc/accept_ride_policies`, { method: 'POST', headers: { apikey: env('ANON_KEY'), Authorization: `Bearer ${mine}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_context: 'payment', p_version: POLICY_VERSION, p_declarations: DECLARATIONS.payment, p_subject_id: booking }) });
same(accepted.status, 200, `payment rules (${await accepted.text()})`);
const first = await ask({ action: 'create', id: booking });
same([first.status, first.test, first.amount, first.key_id], [200, true, 12200, 'rzp_test_standin'], 'an order over the whole amount');
same((await ask({ action: 'create', id: booking, amount: 100 })).amount, 12200, 'an amount from the browser changes nothing');
same([orders.length, orders[0].amount], [1, 12200], 'one order at Razorpay');
same((await ask({ action: 'create', id: booking }, other)).error, 'NOT_FOUND', 'another member cannot pay or see this booking');
same((await ask({ action: 'create', id: booking }, 'not-a-token')).status, 401, 'nobody without sign-in');
ok('"Pay now" makes one order, with the amount of the server, for the passenger only');

tryPay(first.order_id, 'failed', 12200);
await check(); await check();
same([await state(), await told(PASSENGER, 'PAYMENT_FAILED')], ['ready', '1'], 'told once');
ok('a failed payment: the passenger is told once, nothing counts as paid, and the order stays open');

const wrong = tryPay(first.order_id, 'captured', 12200); payments.pop();
same((await ask({ action: 'verify', id: booking, razorpay_payment_id: wrong.id, razorpay_signature: 'a'.repeat(64) })).error, 'INVALID_SIGNATURE', 'false signature');
const cheap = tryPay(first.order_id, 'captured', 100);
same((await ask({ action: 'verify', id: booking, razorpay_payment_id: cheap.id, razorpay_signature: await hmac(SECRET, `${first.order_id}|${cheap.id}`) })).status, 503, 'one rupee is not the price');
payments.pop(); same(await state(), 'ready', 'still unpaid');
ok('a false signature and a smaller amount are refused');

const again = await ask({ action: 'create', id: booking });
same([again.order_id, orders.length], [first.order_id, 1], 'the same order is used again');
const good = tryPay(first.order_id, 'captured', 12200);
down = true; const bad = await check(); down = false;
same([bad.status, await state()], [503, 'ready'], 'Razorpay does not answer');
same((await check()).status, 200, 'the next check works');
same([await state(), await told(PASSENGER, 'RIDE_PAID'), await told(DRIVER, 'RIDE_PAID')], ['payout_due', '1', '1'], 'paid by the check');
await check();
same((await ask({ action: 'create', id: booking })).error, 'ALREADY_PAID', 'nobody pays twice');
same((await ask({ action: 'verify', id: booking, razorpay_payment_id: good.id, razorpay_signature: await hmac(SECRET, `${first.order_id}|${good.id}`) })).status, 'paid', 'a late answer of the browser is harmless');
same([await told(PASSENGER, 'RIDE_PAID'), await sql(`SELECT amount_paise || ' ' || fee_paise || ' ' || gateway_fee_paise FROM public.ride_payments WHERE booking_id = '${booking}'`)], ['1', '12200 2200 288'], 'one record');
ok('the second try is found although the browser was closed and Razorpay was away for a moment, and is recorded once');

await sql(`UPDATE public.ride_payments SET state = 'refund_due' WHERE booking_id = '${booking}'`); // as the reviewer's decision does; ridemate_payments_pglite.mjs checks who may decide
refunds.push({ payment_id: good.id, status: 'pending', amount: 12200 });
await check(); same([await state(), await told(PASSENGER, 'RIDE_REFUNDED')], ['refund_due', '0'], 'a refund on its way is not done');
refunds[0] = { payment_id: good.id, status: 'processed', amount: 5000 };
await check(); same(await state(), 'refund_due', 'a part is not the whole');
refunds.push({ payment_id: good.id, status: 'processed', amount: 7200 });
await check(); await check();
same([await state(), await sql(`SELECT refunded_paise FROM public.ride_payments WHERE booking_id = '${booking}'`), await told(PASSENGER, 'RIDE_REFUNDED')], ['refunded', '12200', '2'], 'refunded');
ok('a refund counts only when Razorpay has finished it, in parts too, and the passenger hears of each part once');

const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: good.id } } } });
const send = async (signature: string) => (await hook(new Request('http://fn.local', { method: 'POST', headers: { 'x-razorpay-signature': signature }, body: event }))).status;
same([await send('b'.repeat(64)), await send('')], [401, 401], 'unsigned messages');
same((await sync(new Request('http://fn.local', { method: 'POST', body: '{}' }))).status, 401, 'the check needs its secret');
ok('messages without the right signature or secret are refused');

const waiting = await sql(`SELECT string_agg(DISTINCT d.event_type, ',' ORDER BY d.event_type) FROM public.ride_deliveries d WHERE d.user_id = '${PASSENGER}' AND d.channel = 'email' AND d.created_at > now() - interval '3 minutes'`);
console.log(`E-mails waiting for the passenger: ${waiting}`);
await sql("UPDATE public.ride_feature_flags SET payments_enabled = false");
Deno.exit(0);
