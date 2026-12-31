// Runs the real sender against the private database, after a journey has left notices there. Only the two outside services are stand-ins.
//   deno run -A --import-map=supabase/functions/test_import_map.json supabase/tests/private/notice_delivery.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { newPushKeys } from '../../functions/_shared/webPush.ts';

const url = Deno.env.get('API_URL') ?? 'http://127.0.0.1:54321';
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error('Refusing to run: the private backend must be on this computer');
for (const [k, v] of Object.entries({ SUPABASE_URL: url, SUPABASE_ANON_KEY: Deno.env.get('ANON_KEY')!, SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SERVICE_ROLE_KEY')!, EMAIL_SCHEDULER_SECRET: 'local', BREVO_API_KEY: 'local', EMAIL_FROM_ADDRESS: 'from@site.test' })) Deno.env.set(k, v);
let handler: (req: Request) => Promise<Response>;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };
await import('../../functions/send_ridemate_notices/index.ts');

const db = createClient(url, Deno.env.get('SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const mails: Array<{ subject: string; htmlContent: string; to: Array<{ email: string }> }> = [], pushes: number[] = [], real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  if (req.url.startsWith('https://api.brevo.com/v3/smtp/email')) { mails.push(await req.json()); return Response.json({ messageId: `<${mails.length}@local>` }, { status: 201 }); }
  if (req.url.startsWith('https://fcm.googleapis.com/')) { pushes.push((await req.arrayBuffer()).byteLength); return new Response(null, { status: 201 }); }
  if (!req.url.startsWith(url)) throw new Error(`Unexpected call to ${req.url}`);
  return real(req);
};
const check = (ok: unknown, text: string) => { if (!ok) { console.error(`FAIL: ${text}`); Deno.exit(1); } console.log(`PASS: ${text}`); };
const run = async () => (await handler(new Request('http://fn.local', { method: 'POST', headers: { 'x-scheduler-secret': 'local' }, body: '{}' }))).json();

const waiting = (await db.from('ride_deliveries').select('id, event_type').eq('status', 'pending').lte('next_try_at', new Date().toISOString())).data ?? [];
const first = await run();
check(waiting.length > 0 && first.email_sent === mails.length && first.failed === 0, `${waiting.length} waiting, ${first.email_sent} e-mails handed over, none failed`);
check((await run()).email_sent === 0 && mails.length === first.email_sent, 'a second run sends nothing twice');
check(mails.every((m) => !/undefined|null|NaN|Reason:|\b\d{12}\b/.test(m.htmlContent) && m.to.length === 1), 'every e-mail is complete, has one reader, and holds no reason and no full bank reference');
console.log([...new Set(mails.map((m) => m.subject.replace(/R[BM]-\S+/g, '…')))].join('\n'));

const { data: member } = await db.from('ride_members').select('user_id').eq('membership_status', 'active').limit(1).single();
const browser = await newPushKeys(), endpoint = `https://fcm.googleapis.com/fcm/send/local-${Date.now()}`;
const made = await db.from('ride_push_devices').insert({ user_id: member!.user_id, endpoint, p256dh: browser.public, auth: 'BTBZMqHH6r4Tts7J_aSIgg', label: 'Local test' });
if (made.error) console.log('(the service may not write devices:', made.error.message, ')');
else {
  await db.from('ride_notifications').insert({ user_id: member!.user_id, event_type: 'BOOKING_DRIVER_ARRIVED', title: 'The driver has arrived', body: 'Please go to the pickup point.', link: '/customer/ridemate' });
  check((await run()).push_sent === 1 && pushes[0] > 100, 'a browser notice is encrypted and handed over once');
  await db.from('ride_push_devices').delete().eq('endpoint', endpoint);
}
Deno.exit(0);
