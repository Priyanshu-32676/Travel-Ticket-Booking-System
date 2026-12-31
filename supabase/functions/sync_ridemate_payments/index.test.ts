import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// Runs the real function against a stand-in for Razorpay and Supabase.
for (const [k, v] of Object.entries({
  SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  RAZORPAY_KEY_ID: 'rzp_live_x', RAZORPAY_KEY_SECRET: 'key-secret', RIDEMATE_RAZORPAY_TEST_KEY_ID: 'rzp_test_x', RIDEMATE_RAZORPAY_TEST_KEY_SECRET: 'test-secret', EMAIL_SCHEDULER_SECRET: 'clock',
})) Deno.env.set(k, v);

let handler: (req: Request) => Promise<Response>;
const realServe = Deno.serve;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('./index.ts');
// deno-lint-ignore no-explicit-any
(Deno as any).serve = realServe;

async function run(routes: Record<string, unknown>, body: unknown = {}, secret = 'clock') {
  const calls: Array<{ url: string; body: string }> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = `${req.method} ${decodeURIComponent(req.url)}`;
    calls.push({ url, body: await req.text() });
    const key = Object.keys(routes).find((r) => url.includes(r));
    return key ? Response.json(routes[key]) : Response.json({ message: 'no route' }, { status: 404 });
  };
  try {
    const res = await handler(new Request('http://fn.test', { method: 'POST', headers: { 'x-scheduler-secret': secret }, body: JSON.stringify(body) }));
    return { status: res.status, data: await res.json(), calls };
  } finally { globalThis.fetch = realFetch; }
}
const OPEN = 'state=in.(creating,ready)', DUE = 'state=eq.refund_due', RECORD = 'rpc/record_ride_payment';
const row = (n: string) => ({ id: n, amount_paise: 24200, currency: 'INR', state: 'ready', gateway_order_id: `order_${n}`, mode: 'live' });
const paid = { id: 'pay_A', order_id: 'order_A', status: 'captured', captured: true, amount: 24200, currency: 'INR', method: 'upi', created_at: 1700000000, amount_refunded: 0, fee: 571, tax: 88 };

Deno.test('records a payment whose passenger closed the browser, and leaves an unpaid one open', async () => {
  const { status, data, calls } = await run({
    [OPEN]: [row('A'), row('B')], [DUE]: [], 'orders/order_A/payments': { items: [paid] }, 'orders/order_B/payments': { items: [] }, 'payments/pay_A': paid, [RECORD]: { status: 'paid' },
  });
  assertEquals([status, data], [200, { checked: 2, paid: 1, refunds: 0, failed: 0 }]);
  const recorded = calls.filter((c) => c.url.includes(RECORD));
  assertEquals(recorded.length, 1);
  assertEquals(JSON.parse(recorded[0].body).p_gateway_fee_paise, 571);
  assertEquals([JSON.parse(recorded[0].body).p_order_id, JSON.parse(recorded[0].body).p_amount_paise], ['order_A', 24200]);
});
Deno.test('tells the passenger when every try has failed, and not while one is still open', async () => {
  const { data, calls } = await run({ [OPEN]: [row('A'), row('B')], [DUE]: [], 'orders/order_A/payments': { items: [{ ...paid, status: 'failed', captured: false }] }, 'orders/order_B/payments': { items: [{ ...paid, order_id: 'order_B', status: 'failed' }, { ...paid, order_id: 'order_B', status: 'authorized' }] }, 'rpc/note_ride_payment_failed': true });
  assertEquals([data.paid, data.failed], [0, 0]);
  assertEquals(calls.filter((c) => c.url.includes('note_ride')).map((c) => JSON.parse(c.body)), [{ p_order_id: 'order_A' }]);
});
Deno.test('records a refund that was made in Razorpay', async () => {
  const { data, calls } = await run({ [OPEN]: [], [DUE]: [{ gateway_payment_id: 'pay_A', mode: 'live' }], 'payments/pay_A/refunds': { items: [{ status: 'processed', amount: 24200 }] }, 'rpc/record_ride_refund': null });
  assertEquals(data.refunds, 1);
  assertEquals(JSON.parse(calls.at(-1)!.body), { p_payment_id: 'pay_A', p_refunded_paise: 24200 });
});
Deno.test('one failing payment does not stop the others, and is reported', async () => {
  const { status, data } = await run({ [OPEN]: [row('X'), row('A')], [DUE]: [], 'orders/order_A/payments': { items: [paid] }, 'payments/pay_A': paid, [RECORD]: { status: 'paid' } });
  assertEquals([status, data], [503, { checked: 2, paid: 1, refunds: 0, failed: 1 }]);
});
Deno.test('answers only to our own schedule, and the key check creates nothing', async () => {
  const stranger = await run({}, {}, 'guess');
  assertEquals([stranger.status, stranger.calls.length], [401, 0]);
  Deno.env.delete('RIDEMATE_RAZORPAY_WEBHOOK_SECRET'); // set by another test file
  const check = await run({ 'GET https://api.razorpay.com/v1/orders?count=1': { items: [] } }, { check: true });
  assertEquals([check.data, check.calls.length], [{ test: 'ready', live: 'ready', names: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RIDEMATE_RAZORPAY_TEST_KEY_ID', 'RIDEMATE_RAZORPAY_TEST_KEY_SECRET'] }, 2]); // names only
  assertEquals(/rzp_|key-secret|test-secret/.test(JSON.stringify(check.data)), false);
});
Deno.test('Sandbox finds test keys that were saved under another name, and never takes a live key', async () => {
  const names = ['RIDEMATE_RAZORPAY_TEST_KEY_ID', 'RIDEMATE_RAZORPAY_TEST_KEY_SECRET'];
  names.forEach((n) => Deno.env.delete(n));
  const asked = { 'GET https://api.razorpay.com/v1/orders?count=1': { items: [] } };
  try {
    assertEquals((await run(asked, { check: true })).data.test, 'missing');
    Deno.env.set('RAZORPAY_TEST_KEY_ID', 'rzp_test_other'); // an id without its secret is not enough
    assertEquals((await run(asked, { check: true })).data.test, 'missing');
    Deno.env.set('RAZORPAY_TEST_KEY_SECRET', 'other-secret');
    assertEquals((await run(asked, { check: true })).data.test, 'ready');
  } finally {
    ['RAZORPAY_TEST_KEY_ID', 'RAZORPAY_TEST_KEY_SECRET'].forEach((n) => Deno.env.delete(n));
    Deno.env.set(names[0], 'rzp_test_x'); Deno.env.set(names[1], 'test-secret');
  }
});
