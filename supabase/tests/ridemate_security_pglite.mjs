// Second step of signing in for staff, recovery codes, "who is there?" before sensitive actions, sealed values and daily limits.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, UPI_ARGS, licence, memberPapers, migrations, sealed } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [BOSS, DESK, DEV, ANITA] = [1, 2, 3, 4].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const now = () => Math.floor(Date.now() / 1000);
let claims = {}; // what the signed session says
const session = (o = {}) => ({ aal: 'aal1', session_id: id(9), amr: [{ method: 'password', timestamp: now() }], ...o });
async function call(user, expr, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user ?? ''}'; SET request.jwt.claims = '${JSON.stringify(claims[user] ?? session())}'; SET ROLE ${user ? 'authenticated' : 'service_role'};`);
  try { return (await db.query(`SELECT ${expr} AS r`, params)).rows[0]?.r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = ''; SET request.jwt.claims = '';"); }
}
const fails = (p, re) => assert.rejects(() => p, re);
const ok = (m) => console.log(`PASS: ${m}`);
for (const u of [BOSS, DESK, DEV, ANITA]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9999999999') ON CONFLICT (id) DO UPDATE SET phone = EXCLUDED.phone`, [u]);
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin'), ($2, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [BOSS, DESK]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [BOSS]);
const state = (u) => call(u, 'public.my_staff_session()');
const flag = (on = true, f = 'membership_enabled') => call(BOSS, `public.set_ride_feature_flag('${f}', ${on}, 'Approved for this test')`);

// 1. Nobody is locked out by the change itself
assert.deepEqual([await state(BOSS), await state(DESK), await state(DEV)], ['ok', 'ok', 'not_staff']);
await flag();
await fails(call(BOSS, 'public.set_staff_second_step_rule(true)'), /Set up your own/);
await fails(call(DESK, 'public.set_staff_second_step_rule(true)'), /FORBIDDEN/);
await fails(call(DEV, 'public.get_staff_security()'), /FORBIDDEN_ROLE/);
ok('without an authenticator app staff works as before, and the rule cannot be switched on by someone who has none');

// 2. With an app the password alone opens nothing
const factor = async (u, status = 'verified') => (await root('INSERT INTO auth.mfa_factors (user_id, status) VALUES ($1, $2) RETURNING id', [u, status]))[0].id;
await factor(BOSS, 'unverified');
assert.equal(await state(BOSS), 'ok', 'an app that was never confirmed does not lock anybody out');
await factor(BOSS);
assert.equal(await state(BOSS), 'second_step');
await fails(flag(), /FORBIDDEN/);
await fails(call(BOSS, 'public.get_ride_admin_overview()'), /FORBIDDEN/);
await fails(call(BOSS, "public.get_admin_revenue_report('2027-01-01', '2027-01-31')"), /FORBIDDEN|AUTH/);
assert.deepEqual(await call(BOSS, 'public.get_staff_security()'), { state: 'second_step' });
claims[BOSS] = session({ aal: 'aal2', amr: [{ method: 'password', timestamp: now() - 7200 }, { method: 'totp', timestamp: now() }] });
assert.equal(await state(BOSS), 'ok');
await flag();
ok('with an app: password alone is refused by every admin rule, password and code work');

// 3. Recovery codes
await fails(call(DESK, 'public.create_staff_recovery_codes()'), /authenticator app first/);
const codes = await call(BOSS, 'public.create_staff_recovery_codes()');
assert.equal(new Set(codes).size, 10); assert.ok(codes.every((c) => /^([0-9a-f]{5}-){3}[0-9a-f]{5}$/.test(c)), codes[0]);
assert.equal((await root(`SELECT count(*)::int n FROM public.staff_recovery_codes c WHERE c::text LIKE '%' || $1 || '%'`, [codes[0].replaceAll('-', '')]))[0].n, 0, 'the code itself is not stored');
const full = claims[BOSS]; claims[BOSS] = session();
assert.equal(await call(BOSS, "public.use_staff_recovery_code('00000-00000-00000-00000')"), false);
await root('INSERT INTO auth.sessions (id, user_id) VALUES ($1, $2), (gen_random_uuid(), $2)', [id(9), BOSS]);
assert.equal(await call(BOSS, `public.use_staff_recovery_code(' ${codes[3].toUpperCase()} ')`), true);
assert.equal(await state(BOSS), 'ok');
assert.deepEqual([(await root('SELECT count(*)::int n FROM auth.sessions WHERE user_id = $1', [BOSS]))[0].n, (await root('SELECT count(*)::int n FROM auth.mfa_factors WHERE user_id = $1', [BOSS]))[0].n], [1, 0]);
await factor(BOSS);
assert.equal(await call(BOSS, `public.use_staff_recovery_code('${codes[3]}')`), false, 'a code works once');
for (let i = 0; i < 2; i += 1) await call(BOSS, "public.use_staff_recovery_code('x')");
await fails(call(BOSS, `public.use_staff_recovery_code('${codes[4]}')`), /RATE_LIMITED/);
claims[BOSS] = full;
ok('lost phone: one code and the password remove the app and end the other sign-ins; a code works once, and guessing stops after five');

// 4. The rule for everybody
assert.equal(await call(BOSS, 'public.set_staff_second_step_rule(true)'), true);
assert.equal(await state(DESK), 'enroll');
await fails(call(DESK, "public.get_admin_revenue_report('2027-01-01', '2027-01-31')"), /FORBIDDEN|AUTH/);
assert.deepEqual([await state(BOSS), await state(DEV)], ['ok', 'not_staff']);
const seen = await call(BOSS, 'public.get_staff_security()');
assert.deepEqual([seen.required, seen.super_admin, seen.recovery_left, seen.staff.filter((s) => s.second_step).length, seen.sessions[0].this], [true, true, 9, 1, true]);
await call(BOSS, 'public.set_staff_second_step_rule(false)');
assert.equal(await state(DESK), 'ok');
ok('the rule sends staff without an app to the setup page, and customers notice nothing');

// 5. Sensitive actions ask again
const names = ['set_ride_payment_mode', 'set_ride_payment_timing', 'set_ride_payment_tester', 'set_ride_feature_flag', 'set_ride_compliance_item', 'set_ride_platform_fee', 'set_ride_contribution_rates', 'set_ride_fare_rules', 'mark_ride_payout_done', 'resolve_ride_payment',
  'decide_ride_fraud_claim', 'mark_ride_fraud_claim_paid', 'set_ride_fraud_maximum', 'suspend_ride_member', 'reinstate_ride_member', 'take_ride_account_action', 'lift_ride_account_action', 'decide_ride_appeal', 'update_my_payment_details', 'update_agency_settings',
  'review_ride_document', 'review_ride_membership', 'review_ride_vehicle', 'save_ride_payout_account', 'open_ride_payout_upi', 'create_staff_recovery_codes', 'set_staff_second_step_rule'];
const guarded = (await root("SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~ 'private\\.need_identity\\('")).map((r) => r.proname);
assert.deepEqual([...names].sort().filter((n) => !guarded.includes(n)), [], 'a later migration must not lose the check');
claims[BOSS] = session({ aal: 'aal2', amr: [{ method: 'password', timestamp: now() }, { method: 'totp', timestamp: now() - 16 * 60 }] });
await fails(flag(), /CONFIRM_IDENTITY/);
await fails(call(BOSS, `public.suspend_ride_member('${DEV}', 'Broke the rules')`), /CONFIRM_IDENTITY/);
await fails(call(BOSS, `public.review_ride_membership('${DEV}', 'active')`), /^(?!.*CONFIRM_IDENTITY)/s); // reviews: one hour
claims[BOSS] = session({ aal: 'aal2', amr: [] });
await fails(flag(), /CONFIRM_IDENTITY/);
claims[DESK] = session({ amr: [{ method: 'password', timestamp: now() - 16 * 60 }] });
assert.equal(await call(DESK, 'public.confirm_my_identity()'), false);
claims[DESK] = session();
assert.equal(await call(DESK, 'public.confirm_my_identity()'), true);
claims[BOSS] = full;
ok(`${names.length} sensitive actions refuse an old sign-in; with an app a new password is not enough`);

// 6. Sealed values
for (const f of ['public_rides_enabled', 'bookings_enabled']) await flag(true, f);
for (const u of [DEV, ANITA]) { await call(u, `public.register_ride_member('Test Person', 'v1', true, true)`); await db.exec(memberPapers(u)); await root(`UPDATE public.ride_members SET membership_status = 'active', identity_verification_status = 'approved', adult_verified_at = now(), phone_verified_at = now() WHERE user_id = $1`, [u]); }
await fails(root(`INSERT INTO public.ride_payout_accounts (user_id, account_name, upi_id) VALUES ($1, 'Dev', 'dev@okbank')`, [DEV]), /ride_payout_accounts_sealed/);
await fails(call(DEV, `public.save_ride_payout_account('Dev Kumar', 'dev@okbank', 'de•••@okbank')`), /VALIDATION_ERROR/);
await call(DEV, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);
claims[DEV] = session({ amr: [{ method: 'password', timestamp: now() - 3600 }] });
await fails(call(DEV, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`), /CONFIRM_IDENTITY/);
delete claims[DEV];
await call(DEV, `public.save_ride_payout_account('Dev Kumar', '${sealed('new@okbank')}', 'ne•••@okbank')`);
assert.equal((await root(`SELECT count(*)::int n FROM public.ride_notifications WHERE user_id = $1 AND event_type = 'PAYOUT_ACCOUNT_CHANGED'`, [DEV]))[0].n, 1);
for (let i = 0; i < 4; i += 1) await call(DEV, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);
await fails(call(DEV, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`), /TOO_MANY_REQUESTS/);
await db.exec(licence(DEV));
await fails(root(`UPDATE public.ride_documents SET doc_number = 'AP3920110012345' WHERE doc_number IS NOT NULL`), /ride_documents_sealed/);
for (const f of ['get_ride_data_keys()', 'list_ride_unsealed(1)', `put_ride_sealed('upi', '${DEV}', 'x', 'y', 'z')`]) for (const u of [DEV, BOSS]) await fails(call(u, `public.${f}`), /permission denied/);
assert.equal((await root(`SELECT count(*)::int n FROM (SELECT public.list_ride_unsealed(2)) x`))[0].n, 2, 'a newer key finds the older values');
await fails(call(null, `public.put_ride_sealed('upi', '${DEV}', 'x', 'plain', 'z')`), /Not sealed/);
assert.equal(await call(null, `public.put_ride_sealed('upi', '${DEV}', 'changed meanwhile', '${sealed('n')}', 'z')`), false);
ok('UPI IDs and licence numbers cannot be stored in plain text; a change needs a recent sign-in, is told to the driver and is limited');

// 7. Limits
await root(`UPDATE public.usage_limits SET per_day = 2 WHERE name = 'travel_requests'`);
const book = () => call(ANITA, `public.create_booking('Flight', 'A', 'B', CURRENT_DATE + 5, NULL, NULL, '[{"full_name": "T", "age": 30, "gender": "female", "passenger_type": "adult"}]')`);
await book(); await book(); await fails(book(), /TOO_MANY_REQUESTS/);
ok('limits are numbers in one table and can be changed');
await db.close();
