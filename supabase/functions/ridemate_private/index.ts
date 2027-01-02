import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { isAuthorizedSchedulerRequest } from '../_shared/scheduler.ts';
import { UUID, safeError } from '../_shared/staff.ts';
import { type Keys, UPI, currentVersion, isSealed, loadKeys, lookupMark, numberHint, plainNumber, seal, unseal, upiHint } from '../_shared/seal.ts';

// The sealed values of RideMate: drivers save their UPI ID here. It is opened for the reviewer who sends the money, or for the passenger who pays the driver directly.
// Nothing of this is ever written to a log.
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const about = (kind: string, owner: string) => `${kind === 'licence' ? 'licence' : 'upi'}:${owner}`;

// Seals what is still plain or uses an older key. Every value is opened again and compared before it replaces the old one.
// deno-lint-ignore no-explicit-any
export async function sealAll(admin: any, keys: Keys) {
  const { data: rows, error } = await admin.rpc('list_ride_unsealed', { p_current: currentVersion(keys) });
  if (error) throw new Error('LIST_UNAVAILABLE');
  const result = { sealed: 0, failed: 0 };
  for (const r of rows ?? []) {
    try {
      const value = isSealed(r.value) ? await unseal(keys, r.value, about(r.kind, r.owner)) : r.value;
      const sealed = await seal(keys, value, about(r.kind, r.owner));
      if (await unseal(keys, sealed, about(r.kind, r.owner)) !== value) throw new Error('CHECK_FAILED');
      const licence = r.kind === 'licence';
      const { data: done, error: refused } = await admin.rpc('put_ride_sealed', { p_kind: r.kind, p_id: r.id, p_old: r.value, p_new: sealed, p_hint: licence ? numberHint(plainNumber(value)) : upiHint(value), p_hash: licence ? await lookupMark(keys, plainNumber(value)) : null });
      if (refused || !done) result.failed += 1; else result.sealed += 1;
    } catch { result.failed += 1; }
  }
  return result;
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
  try {
    if (isAuthorizedSchedulerRequest(req, Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '')) return json(200, await sealAll(admin, await loadKeys(admin)));

    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } });
    const { data: { user: who } } = await user.auth.getUser();
    if (!who) return json(401, { error: 'AUTH_REQUIRED: Please sign in again' });
    const body = await req.json().catch(() => null) ?? {};

    if (body.action === 'save_upi') {
      const upi = String(body.upi ?? '').trim();
      if (!UPI.test(upi)) return json(400, { error: 'VALIDATION_ERROR: Enter a valid UPI ID, for example name@bank' });
      const keys = await loadKeys(admin);
      // Saved with the member's own session, so the database applies the same rules as everywhere.
      const { data, error } = await user.rpc('save_ride_payout_account', { p_name: String(body.name ?? ''), p_upi: await seal(keys, upi, about('upi', who.id)), p_hint: upiHint(upi) });
      return error ? json(400, { error: safeError(error.message) }) : json(200, data);
    }
    if (body.action === 'show_upi') {
      if (!UUID.test(String(body.payment_id))) return json(400, { error: 'VALIDATION_ERROR: Unknown payment' });
      const { data, error } = await user.rpc('open_ride_payout_upi', { p_payment_id: body.payment_id }); // reviewers only, and recorded
      if (error) return json(400, { error: safeError(error.message) });
      return json(200, { upi: await unseal(await loadKeys(admin), data.sealed, about('upi', data.owner)), ref: data.ref });
    }
    if (body.action === 'share_upi') {
      if (!UUID.test(String(body.booking_id))) return json(400, { error: 'VALIDATION_ERROR: Unknown booking' });
      // Only the passenger and the driver of a completed ride whose share is still open, and only if the driver agreed to it.
      const { data, error } = await user.rpc('open_ride_share_upi', { p_booking_id: body.booking_id });
      if (error) return json(400, { error: safeError(error.message) });
      const { sealed, owner, ...rest } = data;
      return json(200, sealed ? { ...rest, upi: await unseal(await loadKeys(admin), sealed, about('upi', owner)) } : rest);
    }
    return json(400, { error: 'VALIDATION_ERROR: Unknown action' });
  } catch (e) {
    const code = e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'UNKNOWN';
    console.error('ridemate_private', code); // the code only, never a value
    return json(503, { error: 'NOT_AVAILABLE: This cannot be opened or saved at the moment. Please try again later' });
  }
}));
