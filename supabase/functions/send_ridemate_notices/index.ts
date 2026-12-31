import { clients, json } from '../_shared/razorpay.ts';
import { sanitizeAppUrl } from '../_shared/email/formatters.ts';
import { hasRideEmail, renderRideEmail } from '../_shared/email/ride.ts';
import { isAuthorizedSchedulerRequest } from '../_shared/scheduler.ts';
import { newPushKeys, sendPush } from '../_shared/webPush.ts';

// Sends what private.queue_ride_notice has put in ride_deliveries: e-mails with the Brevo account of the ticket e-mails, and browser
// notices. The database wakes this function after a new notice, and every minute while something is still due.
const SITE = 'https://yatrasetu-travels.netlify.app';
const NOW = /ARRIV|STARTED|SOON|MESSAGE/; // useless an hour later
type Outcome = { result: string; error?: string; id?: string };

async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!isAuthorizedSchedulerRequest(req, Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '')) return json({ error: 'UNAUTHORIZED' }, 401);
  const { admin } = clients(req);
  const site = sanitizeAppUrl(Deno.env.get('APP_BASE_URL') ?? SITE), brevo = Deno.env.get('BREVO_API_KEY') ?? '', from = Deno.env.get('EMAIL_FROM_ADDRESS') ?? '';
  const call = async (name: string, args = {}) => {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data;
  };

  let keys = await call('get_ride_push_key');
  if (!keys?.private) {
    const made = await newPushKeys();
    if (await call('save_ride_push_key', { p_public: made.public, p_private: made.private })) keys = made;
  }
  const { data: agency } = await admin.from('agency_settings').select('agency_name, email, phone, address').limit(1).maybeSingle();
  const brand = { name: agency?.agency_name || 'YatraSetu Travels', tagline: '', email: agency?.email || '', phone: agency?.phone || '', address: agency?.address || '', websiteUrl: site, logoUrl: `${site}/favicon.png` };

  // deno-lint-ignore no-explicit-any
  async function mail(job: any): Promise<Outcome> {
    if (!brevo || !from) return { result: 'failed', error: 'EMAIL_NOT_CONFIGURED' };
    if (!hasRideEmail(job.event)) return { result: 'failed', error: 'NO_TEMPLATE' };
    const { data, error } = await admin.auth.admin.getUserById(job.user_id);
    if (error && error.status !== 404) return { result: 'retry', error: 'ACCOUNT_LOOKUP_FAILED' }; // only for a moment, so the e-mail is not given up
    if (!data?.user?.email) return { result: 'failed', error: 'NO_RECIPIENT_EMAIL' };
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'api-key': brevo, 'Content-Type': 'application/json', 'X-Idempotency-Key': job.id },
      body: JSON.stringify({ sender: { name: 'YatraSetu RideMate', email: from }, to: [{ email: data.user.email }], tags: ['ridemate'], ...renderRideEmail({ ...job, brand }) }),
    });
    if (res.ok) return { result: 'sent', id: (await res.json().catch(() => ({}))).messageId };
    await res.body?.cancel();
    return { result: [400, 403, 405, 406].includes(res.status) ? 'failed' : 'retry', error: `HTTP_${res.status}` };
  }
  // deno-lint-ignore no-explicit-any
  async function push(job: any): Promise<Outcome> {
    if (!keys?.private) return { result: 'retry', error: 'NO_PUSH_KEY' };
    return await sendPush(job.device, { title: job.title, body: job.body.replaceAll('_', ' ').slice(0, 300), link: job.link || '/customer/ridemate/notifications', tag: job.notice_id }, keys, site, { ttl: NOW.test(job.event) ? 3600 : 21600, urgent: NOW.test(job.event) });
  }

  const count = { email_sent: 0, push_sent: 0, retry: 0, failed: 0, checked: 0 };
  const until = Date.now() + 25_000;
  while (Date.now() < until) {
    const jobs = await call('claim_ride_deliveries', { p_limit: 10 });
    if (!jobs?.length) break;
    // deno-lint-ignore no-explicit-any
    await Promise.all(jobs.map(async (job: any) => {
      const done = await (job.channel === 'email' ? mail(job) : push(job)).catch((e): Outcome => ({ result: 'retry', error: e?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERROR' }));
      await call('finish_ride_delivery', { p_id: job.id, p_result: done.result, p_error: done.error ?? null, p_message_id: done.id ?? null });
      if (done.result === 'sent') count[job.channel === 'email' ? 'email_sent' : 'push_sent']++; else if (done.result === 'retry') count.retry++; else count.failed++;
    }));
  }

  // "Sent" means that Brevo took the e-mail. A little later Brevo knows whether the mailbox took it too.
  if (brevo) {
    for (const { id, message_id: message } of await call('claim_ride_email_checks', { p_limit: 5 }) ?? []) {
      try {
        const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?limit=20&messageId=${encodeURIComponent(message)}`, { headers: { 'api-key': brevo }, signal: AbortSignal.timeout(10000) });
        const seen = new Set(((await res.json()).events ?? []).map((e: { event: string }) => e.event));
        const outcome = ['delivered', 'opened', 'clicks', 'loadedByProxy'].some((e) => seen.has(e)) ? 'delivered' : ['hardBounces', 'invalid'].some((e) => seen.has(e)) ? 'bounced' : seen.has('blocked') ? 'blocked' : null;
        if (outcome) { await call('set_ride_email_outcome', { p_id: id, p_outcome: outcome }); count.checked++; }
      } catch { /* asked again later */ }
    }
  }
  return json(count);
}

Deno.serve(handler);
