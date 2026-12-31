// The money side of a ride in real pages with the real database on this computer: a Super Admin enters a fuel price and testers,
// the driver adds the mileage and publishes with the suggested share, a passenger books, rides and pays, the admin records the UTR.
// Not real: Razorpay (a stand-in below that uses the same database functions; index.test.ts tests the real function), the address service and GPS.
//   Start as described in browser_journey.mjs, then: node supabase/tests/private/fare_journey.mjs
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { licence, memberPapers, vehiclePapers } from '../ridemate_bootstrap.mjs';
import { PASSWORD, accept, legalBasis, person, run, sql, tick } from './world.mjs';

const SITE = process.env.SITE || 'http://localhost:5188';
const RM = `${SITE}/customer/ridemate`;
const shots = process.env.SHOTS;
const ok = (m) => console.log(`PASS: ${m}`);
const PLACES = [['Test Gate Vijayawada', 16.5186, 80.6198], ['Test Station Khammam', 17.2473, 80.1514]]
  .map(([n, latitude, longitude]) => ({ placeId: n, displayName: n, formattedAddress: `${n}, Andhra Pradesh`, city: '', state: 'Andhra Pradesh', countryCode: 'in', latitude, longitude }));

const [driver, rider, stranger, reviewer] = await Promise.all([person('Ravi Testdriver'), person('Meera Testrider'), person('Omar Teststranger'), person('Ride Reviewer', 'reviewer')]);
for (const p of [driver, rider, stranger]) {
  await accept(p, 'join');
  sql(`INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, terms_accepted_at, terms_version, privacy_consent_at) VALUES ('${p.id}', '${p.name.split(' ')[0]}', 'active', 'approved', now(), now(), 'v1', now())`);
  sql(memberPapers(p.id));
}
const plate = `AP39RJ${String(Math.floor(Math.random() * 9000) + 1000)}`;
await accept(driver, 'vehicle');
const car = sql(`INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status) VALUES ('${driver.id}', 'sedan', 'Test', 'Sedan', '${plate}', 'White', 'Petrol', 5, 'approved') RETURNING id`);
await accept(driver, 'driver');
sql(licence(driver.id)); sql(vehiclePapers(driver.id, car));
// Only the database on this computer. world.mjs refuses every other address.
legalBasis();
sql('UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true, public_rides_enabled = true, bookings_enabled = true, payment_mode = \'test\', payment_timing = \'after\', payments_enabled = true, fuel_prices = \'{}\', share_below_percent = 15, share_above_percent = 15');
sql(`INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by) VALUES ('andhra pradesh', true, true, true, true, 'private test on this computer', '${reviewer.id}') ON CONFLICT (state) DO UPDATE SET is_enabled = true, car_enabled = true`);

// What an earlier, interrupted run left open must not appear in this one.
sql(`UPDATE public.ride_passenger_requests SET status = 'CANCELLED' WHERE status = 'OPEN'; UPDATE public.rides SET status = 'CANCELLED' WHERE status IN ('DRAFT', 'PUBLISHED', 'IN_PROGRESS');
  UPDATE public.ride_safety_reports SET status = 'DISMISSED' WHERE status IN ('OPEN', 'IN_REVIEW'); UPDATE public.ride_appeals SET status = 'REJECTED', decision_note = 'Left by an earlier run', decided_at = now() WHERE status = 'OPEN'`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const faults = [];
const refused = []; // calls that the server answered with a refusal
function watch(page) {
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => faults.push(e.message));
  // The ticket admin page asks a train service that is not part of this private backend: that is the 503.
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_|posthog|fonts|status of 400/i.test(m.text()) && !(page.url().endsWith('/admin') && /status of 503/.test(m.text()))) faults.push(`${page.url()} ${m.text()}`); });
  page.on('response', (r) => { if (r.status() === 400) refused.push(new URL(r.url()).pathname.split('/').pop()); });
  return page.route('**/functions/v1/ridemate_geo', async (route) => {
    const body = route.request().postDataJSON() ?? {};
    const json = (o) => route.fulfill({ json: o, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (route.request().method() === 'OPTIONS') return json({});
    if (body.op === 'autocomplete') return json({ results: PLACES.filter((p) => p.displayName.toLowerCase().includes(body.text.toLowerCase())) });
    if (body.op === 'reverse') return json({ results: [PLACES[0]] });
    // The driver publishes only with a route the server itself has in its store, as after a real answer.
    const w = body.waypoints.map((p) => p.map((n) => Number(n.toFixed(5))));
    const line = w.flatMap((p, i) => (i ? [1, 2, 3, 4].map((k) => p.map((n, d) => w[i - 1][d] + ((n - w[i - 1][d]) * k) / 4)) : [p]));
    const answer = { route: { distanceMeters: 135000, durationSeconds: 1200, coordinates: line } };
    sql(`SELECT public.geo_finish('route', '${JSON.stringify({ w })}'::jsonb, '${JSON.stringify(answer)}'::jsonb, 200)`);
    return json(answer);
  });
}
async function signedIn(who, options) {
  const context = await browser.newContext({ ...options, geolocation: { latitude: 16.46, longitude: 80.614, accuracy: 12 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await watch(page);
  await page.goto(`${SITE}/login`);
  await page.getByLabel(/e-?mail/i).first().fill(who.email);
  await page.getByLabel(/^password/i).first().fill(PASSWORD);
  await page.getByRole('button', { name: /^(log ?in|sign ?in)/i }).last().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  return page;
}
const snap = (page, name) => (shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : null);
const choose = async (page, label, text) => { await page.getByRole('combobox', { name: label }).fill(text); await page.getByRole('option', { name: new RegExp(text) }).first().click(); };
const ist = (hours) => new Date(Date.now() + 5.5 * 3600e3 + hours * 3600e3).toISOString();
const told = (who, type) => sql(`SELECT count(*) FROM public.ride_notifications WHERE user_id = '${who.id}' AND event_type = '${type}'`);
const status = (id) => sql(`SELECT status FROM public.ride_bookings WHERE id = '${id}'`);
const bookingId = (page) => page.url().split('/').pop().split(/[?#]/)[0];
const phone = { ...devices['Pixel 7'] };
const [d, m] = await Promise.all([signedIn(driver, phone), signedIn(rider, phone)]);

const admin = await signedIn(reviewer);
await admin.route('**/functions/v1/ridemate_payment', (route) => route.fulfill({ json: { test: 'ready', live: 'ready' }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
const paid = { order: '', payment: '' };
// The stand-in for the function ridemate_payment and for the Razorpay window.
await m.route('**/functions/v1/ridemate_payment', async (route) => {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (route.request().method() === 'OPTIONS') return route.fulfill({ json: {}, headers });
  const body = route.request().postDataJSON();
  if (body.action === 'create') {
    const p = JSON.parse(sql(`SELECT public.reserve_ride_payment('${rider.id}', '${body.id}')`));
    paid.order = `order_${p.id.slice(0, 8)}`; paid.payment = `pay_${p.id.slice(0, 8)}`;
    sql(`UPDATE public.ride_payments SET gateway_order_id = '${paid.order}', state = 'ready' WHERE id = '${p.id}'`);
    return route.fulfill({ json: { key_id: 'rzp_test_standin', test: true, order_id: paid.order, amount: p.amount_paise, currency: 'INR', reference: p.booking_reference }, headers });
  }
  sql(`SELECT public.record_ride_payment('${paid.order}', '${paid.payment}', (SELECT amount_paise FROM public.ride_payments WHERE gateway_order_id = '${paid.order}'), 'INR', 'upi', now(), 642)`);
  return route.fulfill({ json: { status: 'paid' }, headers });
});
await m.addInitScript(() => { window.Razorpay = function Razorpay(o) { this.open = () => o.handler({ razorpay_payment_id: 'pay_x', razorpay_signature: 'x' }); }; });

// 1. The Super Admin enters a price and the testers
await admin.goto(`${SITE}/admin/ridemate?section=settings`);
await admin.getByRole('button', { name: 'Change prices' }).click();
await admin.getByLabel('Petrol, ₹ per litre').fill('100');
await admin.getByRole('button', { name: 'Save prices' }).click();
await admin.getByText('₹100', { exact: true }).waitFor();
for (const p of [driver, rider]) { await admin.getByLabel('E-mail of a member').fill(p.email); await admin.getByRole('button', { name: 'Add tester' }).click(); await admin.getByText(p.email).waitFor(); }
await snap(admin, 'f-settings');
ok('the Super Admin sets the petrol price and adds testers');

// 2. The driver adds the mileage once and publishes with the suggested share
await d.goto(`${RM}/offer`);
await choose(d, 'Pickup location', 'Test Gate'); await choose(d, 'Destination location', 'Test Station');
await d.getByRole('button', { name: 'Continue to Schedule' }).click();
await d.getByLabel('Journey Date (IST)').fill(ist(1.2).slice(0, 10)); await d.getByLabel('Departure Time (IST)').fill(ist(1.2).slice(11, 16));
await d.getByRole('button', { name: 'Continue to Vehicle' }).click();
await d.getByRole('button', { name: /Test Sedan/ }).click();
for (let i = 0; i < 2; i += 1) await d.getByRole('button', { name: 'Increase seats offered' }).click();
await d.getByRole('button', { name: 'Continue to Preferences' }).click();
await d.getByLabel(/Mileage of your Test Sedan/).fill('90');
await d.getByRole('button', { name: 'Save mileage' }).click();
await d.getByText(/between 6 and 40 km/).waitFor();
await d.getByLabel(/Mileage of your Test Sedan/).fill('15');
await d.getByRole('button', { name: 'Save mileage' }).click();
const amount = d.getByLabel(/Amount per seat/);
await amount.waitFor();
assert.equal(await amount.inputValue(), '225'); // 135 km / 15 x ₹100 = ₹900 for four people
await amount.fill('300'); await d.getByText('At most ₹258 for this trip.').waitFor();
await amount.fill('258');
await d.getByLabel('Your UPI ID').fill('ravi.test@okbank'); await d.getByLabel('Name on that account').fill('Ravi Testdriver');
await snap(d, 'f-offer');
await d.getByRole('button', { name: 'Review & Publish' }).click();
await tick(d.getByRole('group', { name: 'Before you publish' }));
await d.getByRole('button', { name: 'Publish Ride' }).click();
await d.getByRole('heading', { name: 'Ride Published' }).waitFor();
const ride = sql(`SELECT id FROM public.rides WHERE rider_id = '${driver.id}' ORDER BY created_at DESC LIMIT 1`);
ok('the driver enters the mileage once, sees ₹900 and ₹225, and may choose up to ₹258');

// 3. The passenger sees the highest total and books without paying
await m.goto(`${RM}/rides/${ride}`);
await choose(m, 'Your pickup', 'Test Gate'); await choose(m, 'Your drop', 'Test Station');
await m.getByRole('button', { name: 'Continue' }).click(); await m.getByRole('button', { name: 'Increase seats' }).click();
await m.getByRole('button', { name: 'Continue' }).click();
await m.getByText('At most ₹621.20').waitFor(); // 2 x 258 + 20% + ₹2
await m.getByText('How this is calculated').click();
await snap(m, 'f-book');
await tick(m.getByRole('group', { name: 'Before you ask for a seat' }));
await m.getByRole('button', { name: 'Send request' }).click();
await m.waitForURL(/\/bookings\//);
const booking = m.url().split('/').pop().split(/[?#]/)[0];
assert.equal(sql(`SELECT count(*) FROM public.ride_payments WHERE booking_id = '${booking}'`), '0');
// A third person joins, so that four people share the cost. Two people and one: ₹225 for each seat.
await accept(driver, 'driver');
const as = (who, q) => sql(`SELECT set_config('request.jwt.claims', '{"sub":"${who.id}","role":"authenticated"}', false); ${q}`);
as(driver, `SELECT public.respond_ride_booking('${booking}', true)`);
sql(`INSERT INTO public.ride_payment_testers (user_id, added_by) VALUES ('${stranger.id}', '${reviewer.id}')`);
await m.reload(); await m.getByText('At most', { exact: true }).waitFor();
await m.getByRole('button', { name: /^Pay/ }).waitFor({ state: 'detached' });
await snap(m, 'f-booked');
ok('the passenger sees every part of the total before booking and pays nothing yet');

// 4. The ride ends: the final amount, the notice, the payment
sql(`UPDATE public.ride_bookings SET status = 'IN_PROGRESS' WHERE id = '${booking}'; UPDATE public.rides SET status = 'IN_PROGRESS' WHERE id = '${ride}'`);
as(driver, `SELECT public.advance_ride_booking('${booking}', 'COMPLETED')`);
assert.equal(sql(`SELECT contribution_paise || ' ' || platform_fee_paise || ' ' || transaction_fee_paise FROM public.ride_bookings WHERE id = '${booking}'`), '51600 10320 200'); // with two passengers ₹300 each, but ₹258 was agreed
assert.equal(told(rider, 'PAYMENT_DUE'), '1');
await m.goto(`${RM}/payments`);
await m.getByText('To pay').first().waitFor();
await snap(m, 'f-due');
await m.getByRole('link', { name: 'Pay now' }).click();
await tick(m.getByRole('group', { name: 'Before you pay' }));
await m.getByRole('button', { name: /^Pay ₹621/ }).click();
await m.getByText('Paid.', { exact: true }).waitFor();
assert.equal(sql(`SELECT state || ' ' || amount_paise || ' ' || gateway_fee_paise FROM public.ride_payments WHERE booking_id = '${booking}'`), 'payout_due 62120 642');
await m.goto(`${RM}/payments`); await m.getByRole('button', { name: 'Receipt' }).click();
await m.getByRole('dialog', { name: 'Payment receipt' }).getByText(paid.payment).waitFor();
await snap(m, 'f-receipt');
if (shots) await m.pdf?.({ path: `${shots}/f-receipt.pdf` }).catch(() => {});
ok('after the ride the passenger is told, pays the server’s amount and has a receipt');

// 5. The admin sends the share by UPI and records it once
await admin.goto(`${SITE}/admin/ridemate?section=payments`);
await admin.getByLabel('Money').selectOption('test');
await admin.getByText('Drivers: still to send').waitFor();
await admin.getByText('ra•••@okbank').waitFor(); assert.equal(await admin.getByText('ravi.test@okbank').count(), 0);
await admin.getByRole('button', { name: 'Show UPI ID' }).click(); await admin.getByText('ravi.test@okbank').waitFor();
assert.match(sql(`SELECT upi_id FROM public.ride_payout_accounts WHERE user_id = '${driver.id}'`), /^enc:v1:/);
await admin.getByRole('button', { name: 'Record payout' }).click();
const box = admin.getByRole('dialog');
const utr = `SANDBOX${run}`;
await box.getByRole('textbox').fill(utr);
await box.getByRole('button', { name: 'Record payout' }).click();
await admin.getByRole('button', { name: 'Record payout' }).waitFor({ state: 'detached' });
await admin.getByText('Drivers: already sent').locator('xpath=following-sibling::dd').filter({ hasNotText: /^₹0$/ }).waitFor(); // the accounts follow at once
await admin.getByRole('combobox', { name: /^Show/ }).selectOption('payout_done');
await admin.getByText(/You recorded this; no bank has confirmed it/).last().waitFor();
await snap(admin, 'f-admin');
assert.equal(await admin.getByRole('button', { name: 'Record payout' }).count(), 0);
assert.equal(told(driver, 'PAYOUT_SENT'), '1');
await d.goto(`${RM}/payments?as=driver`);
await d.getByText(utr).waitFor();
await snap(d, 'f-driver');
ok('the admin records the UTR once, the driver is told and sees it under Payments');

assert.deepEqual(faults, []);
sql(`DELETE FROM public.ride_payment_testers; UPDATE public.ride_feature_flags SET payments_enabled = false, fuel_prices = '{}'`);
await browser.close();
console.log(`Fare journey ${run} passed on the private backend. Refused calls: ${refused.join(', ') || 'none'}`);
