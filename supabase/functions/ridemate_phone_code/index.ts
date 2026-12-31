import { withCors } from '../_shared/cors.ts';
import { clients, json } from '../_shared/razorpay.ts';

// Sends a code to the mobile number in the member's profile. Needs an account with an SMS provider (MSG91) and a template registered under
// TRAI's DLT rules: secrets MSG91_AUTH_KEY and MSG91_TEMPLATE_ID (template variable: code). Without them nothing is sent and nobody is confirmed.
const NEEDED = ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'];

async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const bearer = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const { user, admin } = clients(req);
  const { data } = bearer ? await user.auth.getUser(bearer) : { data: null };
  if (!data?.user) return json({ error: 'AUTH_REQUIRED' }, 401);
  const missing = NEEDED.filter((name) => !Deno.env.get(name));
  if ((await req.json().catch(() => null))?.check === true) return json({ ready: missing.length === 0, missing });
  if (missing.length) return json({ error: 'SMS_NOT_SET_UP', message: 'Codes by SMS are not available yet. Our team confirms your number with a call.' }, 503);
  const { data: code, error } = await admin.rpc('start_ride_phone_code', { p_user: data.user.id });
  if (error) return json({ error: 'NOT_SENT', message: error.message.replace(/^[A-Z_]+:\s*/, '') }, 409);
  try {
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST', signal: AbortSignal.timeout(10000), headers: { authkey: Deno.env.get('MSG91_AUTH_KEY')!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: Deno.env.get('MSG91_TEMPLATE_ID'), recipients: [{ mobiles: `91${code.phone}`, code: code.code }] }),
    });
    const answer = await res.json().catch(() => null);
    if (!res.ok || answer?.type !== 'success') throw new Error('REFUSED');
  } catch { return json({ error: 'NOT_SENT', message: 'The SMS could not be sent. Please try again in a few minutes.' }, 502); }
  return json({ sent: true, ends_with: code.phone.slice(-4) });
}

Deno.serve(withCors(handler));
