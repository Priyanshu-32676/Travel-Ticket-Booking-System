import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// Runs the real functions against a stand-in for Razorpay and Supabase.
const env = {
  SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  RAZORPAY_KEY_ID: 'rzp_live_x', RAZORPAY_KEY_SECRET: 'key-secret', RIDEMATE_RAZORPAY_TEST_KEY_ID: 'rzp_test_x', RIDEMATE_RAZORPAY_TEST_KEY_SECRET: 'test-secret', RIDEMATE_RAZORPAY_WEBHOOK_SECRET: 'hook-secret',
};
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);

const BOOKING = '11111111-1111-4111-8111-111111111111';
const ROW = { id: '22222222-2222-4222-8222-222222222222', amount_paise: 25000, currency: 'INR', state: 'ready', gateway_order_id: 'order_R', mode: 'live' };
const PAID = { id: 'pay_1', order_id: 'order_R', status: 'captured', captured: true, amount: 25000, currency: 'INR', method: 'upi', created_at: 1700000000, amount_refunded: 0 };

let routes: Record<string, unknown> = {};
let calls: Array<{ url: string; body: Record<string, unknown> | null; key: string }> = [];
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  const text = await req.text();
  calls.push({ url: `${req.method} ${req.url}`, body: text ? JSON.parse(text) : null, key: new URL(req.url).hostname === 'api.razorpay.com' ? atob(req.headers.get('Authorization')!.slice(6)) : '' });
  const key = Object.keys(routes).find((r) => `${req.method} ${req.url}`.includes(r));
  if (!key) return new Response(JSON.stringify({ message: `no route for ${req.url}` }), { status: 404 });
  return new Response(JSON.stringify(routes[key]), { headers: { 'Content-Type': 'application/json' } });
};
const called = (part: string) => calls.filter((c) => c.url.includes(part));

const handlers: Array<(req: Request) => Promise<Response>> = [];
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: (req: Request) => Promise<Response>) => { handlers.push(h); };
await import('./index.ts');
await import('../ridemate_payment_webhook/index.ts');
const [payment, webhook] = handlers;

const LOGIN = { '/auth/v1/user': { id: 'u1', email_confirmed_at: '2026-01-01' }, '/rest/v1/user_roles': { role: 'customer' } };
async function hmac(message: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function post(body: unknown, extra: Record<string, unknown>, headers: Record<string, string> = { Authorization: 'Bearer t' }) {
  routes = { ...LOGIN, ...extra };
  calls = [];
  const res = await payment(new Request('http://fn.test', { method: 'POST', headers, body: JSON.stringify(body) }));
  return [res.status, await res.json()];
}
async function hook(event: unknown, extra: Record<string, unknown>, secret = 'hook-secret') {
  routes = extra;
  calls = [];
  const raw = JSON.stringify(event);
  const res = await webhook(new Request('http://fn.test', { method: 'POST', headers: { 'x-razorpay-signature': await hmac(raw, secret) }, body: raw }));
  return [res.status, await res.json()];
}

const RESERVE = 'rpc/reserve_ride_payment';
const RECORD = 'rpc/record_ride_payment';

Deno.test('create charges the amount held in the database, not one sent by the browser', async () => {
  const [status, data] = await post({ action: 'create', id: BOOKING, amount: 1 }, {
    [RESERVE]: { ...ROW, state: 'creating', gateway_order_id: null, booking_reference: 'RB-1', fresh: true },
    'POST https://api.razorpay.com/v1/orders': { id: 'order_R', amount: 25000, currency: 'INR' },
    'PATCH http://db.test/rest/v1/ride_payments': [{ id: ROW.id }],
  });
  assertEquals([status, data.order_id, data.amount, data.key_id, data.test], [200, 'order_R', 25000, 'rzp_live_x', false]);
  assertEquals(called('razorpay.com/v1/orders')[0].body?.amount, 25000);
  assertEquals(called(RESERVE)[0].body, { p_passenger_id: 'u1', p_booking_id: BOOKING });
});

Deno.test('create reuses an open order, and never opens checkout over a payment that already went through', async () => {
  const open = { [RESERVE]: { ...ROW, booking_reference: 'RB-1', fresh: false } };
  const [ok, again] = await post({ action: 'create', id: BOOKING }, { ...open, 'orders/order_R/payments': { items: [] } });
  assertEquals([ok, again.order_id], [200, 'order_R']);
  assertEquals(called('POST https://api.razorpay.com').length, 0);

  const [status, data] = await post({ action: 'create', id: BOOKING }, {
    ...open, 'orders/order_R/payments': { items: [PAID] }, 'payments/pay_1': PAID, [RECORD]: { status: 'paid' },
  });
  assertEquals([status, data.error], [409, 'ALREADY_PAID']);
  assertEquals(called(RECORD).length, 1);
});

Deno.test('verify needs a signed-in passenger and a genuine Razorpay signature', async () => {
  assertEquals((await post({ action: 'create', id: BOOKING }, {}, {}))[0], 401);
  const good = { 'GET http://db.test/rest/v1/ride_payments': ROW, 'payments/pay_1': PAID, [RECORD]: { status: 'paid' } };
  const body = { action: 'verify', id: BOOKING, razorpay_payment_id: 'pay_1' };
  assertEquals((await post({ ...body, razorpay_signature: 'a'.repeat(64) }, good))[1], { error: 'INVALID_SIGNATURE' });
  assertEquals(called(RECORD).length, 0);
  const signed = { ...body, razorpay_signature: await hmac('order_R|pay_1', 'key-secret') };
  assertEquals((await post(signed, good))[1], { status: 'paid' });
  assertEquals(called(RECORD)[0].body?.p_amount_paise, 25000);
  assertEquals((await post(signed, { ...good, 'payments/pay_1': { ...PAID, status: 'authorized', captured: false } }))[1], { status: 'pending' });
  assertEquals(called(RECORD).length, 0);
});

Deno.test('webhook checks its signature, ignores ticket payments, and counts only processed refunds', async () => {
  const captured = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } };
  assertEquals((await hook(captured, {}, 'wrong'))[0], 401);
  // The wrong signature is counted for System health, even when that fails. Nothing else is asked: no payment, no Razorpay.
  assertEquals(calls.map((c) => [c.url, c.body]), [['POST http://db.test/rest/v1/rpc/count_security_event', { p_kind: 'bad_payment_signature' }]]);
  assertEquals((await hook(captured, { 'payments/pay_1': PAID, 'rest/v1/ride_payments': [] }))[1], { received: true, ignored: true });
  assertEquals(called(RECORD).length, 0);

  const [status] = await hook({ event: 'refund.processed', payload: { refund: { entity: { payment_id: 'pay_1' } } } }, {
    'payments/pay_1/refunds': { items: [{ status: 'processed', amount: 10000 }, { status: 'pending', amount: 15000 }] },
    'payments/pay_1': { ...PAID, amount_refunded: 25000 }, 'rest/v1/ride_payments': [{ id: ROW.id }],
    [RECORD]: { status: 'paid' }, 'rpc/record_ride_refund': null,
  });
  assertEquals(status, 200);
  assertEquals(called('rpc/record_ride_refund')[0].body, { p_payment_id: 'pay_1', p_refunded_paise: 10000 });
});

Deno.test('only a reviewer can check a refund', async () => {
  assertEquals((await post({ action: 'sync_refund', id: ROW.id }, {}))[0], 403);
  assertEquals((await post({ action: 'sync_refund', id: ROW.id }, {
    'rpc/get_ride_payment_gateway_id': 'pay_1', 'GET http://db.test/rest/v1/ride_payments': { mode: 'live' }, 'payments/pay_1/refunds': { items: [{ status: 'processed', amount: 25000 }] }, 'rpc/record_ride_refund': null,
  }))[1], { refunded_paise: 25000 });
});

Deno.test('a sandbox payment uses only the test keys, from the order to the refund', async () => {
  const test = { ...ROW, mode: 'test' };
  const [status, data] = await post({ action: 'create', id: BOOKING }, {
    [RESERVE]: { ...test, state: 'creating', gateway_order_id: null, booking_reference: 'RB-1', fresh: true },
    'POST https://api.razorpay.com/v1/orders': { id: 'order_R', amount: 25000, currency: 'INR' },
    'PATCH http://db.test/rest/v1/ride_payments': [{ id: ROW.id }],
  });
  assertEquals([status, data.key_id, data.test], [200, 'rzp_test_x', true]);
  assertEquals(called('razorpay.com').map((c) => c.key), ['rzp_test_x:test-secret']);

  const good = { 'GET http://db.test/rest/v1/ride_payments': test, 'payments/pay_1': PAID, [RECORD]: { status: 'paid' } };
  const body = { action: 'verify', id: BOOKING, razorpay_payment_id: 'pay_1' };
  assertEquals((await post({ ...body, razorpay_signature: await hmac('order_R|pay_1', 'key-secret') }, good))[1], { error: 'INVALID_SIGNATURE' }); // signed with the live key
  assertEquals((await post({ ...body, razorpay_signature: await hmac('order_R|pay_1', 'test-secret') }, good))[1], { status: 'paid' });
  await post({ action: 'sync_refund', id: ROW.id }, {
    'rpc/get_ride_payment_gateway_id': 'pay_1', 'GET http://db.test/rest/v1/ride_payments': { mode: 'test' }, 'payments/pay_1/refunds': { items: [] } });
  assertEquals(called('razorpay.com').map((c) => c.key), ['rzp_test_x:test-secret']);
});

Deno.test('a live payment is refused while only test keys are saved', async () => {
  Deno.env.set('RAZORPAY_KEY_ID', 'rzp_test_y');
  try {
    const answer = await post({ action: 'create', id: BOOKING }, { [RESERVE]: { ...ROW, booking_reference: 'RB-1', fresh: true }, 'rpc/release_ride_payment': true });
    assertEquals(answer, [503, { error: 'GATEWAY_NOT_CONFIGURED' }]);
    assertEquals(called('razorpay.com').length, 0);
    assertEquals(called('rpc/release_ride_payment').map((c) => c.body), [{ p_payment: ROW.id }]); // the passenger can pay once the keys are there
  } finally { Deno.env.set('RAZORPAY_KEY_ID', 'rzp_live_x'); }
});

Deno.test('only a reviewer sees which keys work, and never the keys', async () => {
  assertEquals((await post({ action: 'status' }, {}))[0], 403);
  assertEquals(called('razorpay.com').length, 0);
  assertEquals(await post({ action: 'status' }, { 'rpc/get_ride_payment_testers': [], 'orders?count=1': { items: [] } }), [200, { test: 'ready', live: 'ready' }]);
  Deno.env.delete('RIDEMATE_RAZORPAY_TEST_KEY_ID');
  assertEquals(await post({ action: 'status' }, { 'rpc/get_ride_payment_testers': [] }), [200, { test: 'missing', live: 'refused' }]);
  Deno.env.set('RIDEMATE_RAZORPAY_TEST_KEY_ID', 'rzp_test_x');
});
