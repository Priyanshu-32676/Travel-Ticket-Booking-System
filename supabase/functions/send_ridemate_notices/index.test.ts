import { assert, assertEquals, assertMatch, assertNotMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { hasRideEmail, renderRideEmail } from '../_shared/email/ride.ts';
import { newPushKeys } from '../_shared/webPush.ts';

for (const [k, v] of Object.entries({ SUPABASE_URL: 'http://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', EMAIL_SCHEDULER_SECRET: 'clock' })) Deno.env.set(k, v);
let handler: (req: Request) => Promise<Response>;
const realServe = Deno.serve;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('./index.ts');
// deno-lint-ignore no-explicit-any
(Deno as any).serve = realServe;

const KEYS = await newPushKeys(), BROWSER = await newPushKeys();
const brand = { name: 'Yaarido', tagline: '', email: 'help@site.test', phone: '1', address: '', websiteUrl: 'https://site.test', logoUrl: 'https://site.test/l.png' };
const facts = { booking: 'RB-1', ride: 'RM-1', seats: 1, driver: false, departure: '02 Jan 2027, 08:30 am IST', test: false, share_paise: 22500, fees_paise: 4700, tax_paise: 0, total_paise: 27200, payment_id: 'pay_1', paid_paise: 27200, refunded_paise: 0, payout_paise: 22500 };
const job = (channel: string, id = channel) => ({ id, channel, attempts: 1, user_id: 'u1', event: 'PAYMENT_DUE', title: 'Pay for your ride', body: 'The total for RB-1 is ₹272.', link: '/customer/ridemate/bookings/1', notice_id: 'n1', name: 'Anita', facts, device: channel === 'push' ? { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: BROWSER.public, auth: 'BTBZMqHH6r4Tts7J_aSIgg' } : null });

async function run(jobs: unknown[], { brevo = 201, configured = true, secret = 'clock', checks = [] as unknown[], events = [] as unknown[], key = KEYS as unknown } = {}) {
  if (configured) { Deno.env.set('BREVO_API_KEY', 'mail-key'); Deno.env.set('EMAIL_FROM_ADDRESS', 'from@site.test'); } else Deno.env.delete('BREVO_API_KEY');
  const calls: Array<{ url: string; body: string }> = [], real = globalThis.fetch;
  let left = [jobs, []];
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init), url = decodeURIComponent(req.url), host = new URL(req.url).hostname;
    calls.push({ url, body: await req.clone().text().catch(() => '') });
    if (url.includes('statistics/events')) return Response.json({ events });
    if (host === 'api.brevo.com') return Response.json({ messageId: '<m1>' }, { status: brevo });
    if (host === 'fcm.googleapis.com') return new Response(null, { status: 201 });
    if (url.includes('claim_ride_deliveries')) { const now = left[0]; left = [left[1], []]; return Response.json(now); }
    if (url.includes('claim_ride_email_checks')) return Response.json(checks);
    if (url.includes('get_ride_push_key')) return Response.json(key);
    if (url.includes('save_ride_push_key')) return Response.json(true);
    if (url.includes('/admin/users/')) return Response.json({ id: 'u1', email: 'anita@mail.test' });
    if (url.includes('agency_settings')) return Response.json([{ agency_name: 'Yaarido' }]);
    return Response.json(null);
  };
  try {
    const res = await handler(new Request('http://fn.test', { method: 'POST', headers: { 'x-scheduler-secret': secret }, body: '{}' }));
    return { status: res.status, data: await res.json(), calls, finished: calls.filter((c) => c.url.includes('finish_ride_delivery')).map((c) => JSON.parse(c.body)) };
  } finally { globalThis.fetch = real; }
}

Deno.test('sends an e-mail and a browser notice, and reports what the providers answered', async () => {
  const { data, calls, finished } = await run([job('email'), job('push')]);
  assertEquals([data.email_sent, data.push_sent, data.failed], [1, 1, 0]);
  assertEquals(finished.find((f) => f.p_id === 'email'), { p_id: 'email', p_result: 'sent', p_error: null, p_message_id: '<m1>' });
  const mail = JSON.parse(calls.find((c) => c.url.endsWith('/smtp/email'))!.body);
  assertEquals([mail.to, mail.subject], [[{ email: 'anita@mail.test' }], 'Pay for your ride | RB-1']);
  assertNotMatch(calls.find((c) => c.url.includes('fcm'))!.body, /Pay for your ride|RB-1/); // the push service sees only encrypted bytes
});
Deno.test('without a provider an e-mail is recorded as failed, never as sent', async () => {
  const { data, finished, calls } = await run([job('email')], { configured: false });
  assertEquals([data.email_sent, finished[0].p_result, finished[0].p_error, calls.some((c) => c.url.includes('brevo'))], [0, 'failed', 'EMAIL_NOT_CONFIGURED', false]);
  assertEquals((await run([job('email')], { brevo: 500 })).finished[0].p_result, 'retry');
  assertEquals((await run([job('email')], { brevo: 400 })).finished[0].p_result, 'failed');
});
Deno.test('asks the provider later whether the mailbox took it', async () => {
  const outcome = async (event: string) => { const { calls } = await run([], { checks: [{ id: 'd1', message_id: '<m1>' }], events: [{ event: 'requests' }, { event }] }); const c = calls.find((x) => x.url.includes('set_ride_email_outcome')); return c ? JSON.parse(c.body).p_outcome : null; };
  assertEquals([await outcome('delivered'), await outcome('hardBounces'), await outcome('blocked'), await outcome('deferred')], ['delivered', 'bounced', 'blocked', null]);
});
Deno.test('makes the key pair once, and answers only to our own schedule', async () => {
  assert((await run([], { key: null })).calls.some((c) => c.url.includes('save_ride_push_key')));
  assert(!(await run([])).calls.some((c) => c.url.includes('save_ride_push_key')));
  const stranger = await run([job('email')], { secret: 'guess' });
  assertEquals([stranger.status, stranger.calls.length], [401, 0]);
});
Deno.test('every kind that may be sent by e-mail has a template', async () => {
  const files = ['20270119090000_ridemate_communication.sql', '20270209090000_ride_fee_first.sql'];
  const sql = (await Promise.all(files.map((f) => Deno.readTextFile(new URL(`../../migrations/${f}`, import.meta.url))))).join('\n');
  const kinds = [...sql.matchAll(/\('([A-Z_]+)', '\w+', (?:true|false), true, (?:true|false)\)/g)].map((m) => m[1]);
  assert(kinds.length > 30 && kinds.includes('SHARE_SENT'));
  assertEquals(kinds.filter((k) => !hasRideEmail(k)), []);
});
Deno.test('paying the driver directly: the receipt is for the fee, and the share is named apart', () => {
  const mail = (event: string, more = {}) => renderRideEmail({ event, title: 'Title', body: 'Body', link: '/customer/ridemate/bookings/1', name: 'Anita', facts: { ...facts, direct: true, paid_paise: 4700, ...more }, brand }).textContent;
  assertMatch(mail('RIDE_PAID'), /Yaarido fees: [^\n]*47[\s\S]*Total: [^\n]*47[\s\S]*Paid: [^\n]*47[\s\S]*To your driver by UPI, after the ride: [^\n]*225/);
  assertNotMatch(mail('RIDE_PAID'), /272/);
  assertNotMatch(mail('RIDE_PAID', { driver: true }), /fees|pay_1/);
  assertMatch(mail('PAYMENT_DUE'), /To your driver by UPI: [^\n]*225[\s\S]*Pay your driver: https/);
  assertNotMatch(mail('PAYMENT_DUE'), /47|272|Pay only on the/);
  assertMatch(mail('PAYMENT_FAILED'), /Total: [^\n]*47/);
  assertMatch(mail('SHARE_SENT', { driver: true, test: true }), /No real money moves[\s\S]*No bank has confirmed/);
});
Deno.test('e-mails carry references and links, and nothing private', () => {
  const mail = (event: string, more = {}) => renderRideEmail({ event, title: 'Title', body: 'Body', link: '/customer/ridemate/bookings/1', name: 'Anita', facts, brand, ...more });
  const refused = mail('REVIEW_NEEDS_ACTION', { title: 'Changes needed: identity proof', body: 'Your identity proof was not approved. Reason: the face is not visible' });
  assertNotMatch(refused.htmlContent + refused.textContent + refused.subject, /face|identity proof was|Changes needed/);
  const receipt = mail('RIDE_PAID');
  for (const text of [receipt.htmlContent, receipt.textContent]) assertMatch(text, /RB-1[\s\S]*225[\s\S]*47[\s\S]*272[\s\S]*pay_1/);
  assertMatch(receipt.htmlContent, /https:\/\/site\.test\/customer\/ridemate\/bookings\/1/);
  assertMatch(receipt.htmlContent, /notifications\?settings=1/);
  assertNotMatch(receipt.htmlContent, /Sandbox/);
  assertMatch(mail('PAYMENT_DUE', { facts: { ...facts, test: true } }).textContent, /No real money/);
  assertMatch(mail('PAYOUT_SENT', { body: '₹225 was sent to your UPI ID. UTR 123456789012.' }).textContent, /\*9012|\*+9012/);
  assertNotMatch(mail('PAYOUT_SENT', { body: 'UTR 123456789012.' }).htmlContent, /123456789012/);
  assertMatch(mail('BOOKING_CONFIRMED', { title: '<b>x</b>' }).htmlContent, /&lt;b&gt;x/);
});
