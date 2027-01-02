// A driver, a passenger and a reviewer use the real pages with real sign-in and the real database on this computer:
// publish, search, book, chat, live position, start code, trip link, rating; then a ride request with an offer, and a dispute.
// Papers are approved directly here, because sending and checking them is what upload_journey.mjs and browser_journey.mjs prove.
// Not real: the address service (a short list of test places, so no map credits are used) and the phone's GPS (set by the browser).
//   Start as described in browser_journey.mjs, then: node supabase/tests/private/ride_journey.mjs
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { licence, memberPapers, vehiclePapers } from '../ridemate_bootstrap.mjs';
import { PASSWORD, accept, legalBasis, person, run, specimens, sql, tick } from './world.mjs';

const SITE = process.env.SITE || 'http://localhost:5188';
const RM = `${SITE}/customer/ridemate`;
const shots = process.env.SHOTS;
const ok = (m) => console.log(`PASS: ${m}`);
const PLACES = [['Test Gate Vaddeswaram', 16.4419, 80.6226], ['Test Stop Tadepalli', 16.482, 80.602], ['Test Corner Undavalli', 16.495, 80.6207], ['Test Station Vijayawada', 16.5186, 80.6198]]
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
sql('UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true, public_rides_enabled = true, bookings_enabled = true, chat_enabled = true, live_location_enabled = true, payments_enabled = false');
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
  // The ticket admin page asks a train and a refund service that are not part of this private backend.
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_|posthog|fonts|status of 400/i.test(m.text()) && !(page.url().endsWith('/admin') && (/status of 503/.test(m.text()) || m.location().url.endsWith('/functions/v1/manage_refund_case')))) faults.push(`${page.url()} ${m.text()}`); });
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
    const answer = { route: { distanceMeters: 9400, durationSeconds: 1200, coordinates: line } };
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

async function offer(hours, { stop = false, draft = false } = {}) {
  await d.goto(`${RM}/offer`);
  await choose(d, 'Pickup location', 'Test Gate');
  await choose(d, 'Destination location', 'Test Station');
  if (stop) { await d.getByRole('button', { name: 'Add a stop on the way' }).click(); await choose(d, 'Stop 1', 'Test Stop'); }
  await d.getByRole('button', { name: 'Continue to Schedule' }).click();
  await d.getByLabel('Journey Date (IST)').fill(ist(hours).slice(0, 10));
  await d.getByLabel('Departure Time (IST)').fill(ist(hours).slice(11, 16));
  await d.getByRole('button', { name: 'Continue to Vehicle' }).click();
  await d.getByRole('button', { name: /Test Sedan/ }).click();
  await d.getByRole('button', { name: 'Increase seats offered' }).click();
  await d.getByRole('button', { name: 'Continue to Preferences' }).click();
  await d.getByLabel('Notes for passengers').fill('PRIVATE TEST RIDE');
  await d.getByRole('button', { name: 'Review & Publish' }).click();
  await tick(d.getByRole('group', { name: 'Before you publish' }));
  if (draft) { await d.getByRole('button', { name: 'Save as Draft' }).click(); await d.getByText(/Draft saved/).waitFor(); return; }
  await d.getByRole('button', { name: 'Publish Ride' }).click();
  await d.getByRole('heading', { name: 'Ride Published' }).waitFor();
}
const newest = () => sql(`SELECT id FROM public.rides WHERE rider_id = '${driver.id}' ORDER BY created_at DESC LIMIT 1`);

// 1. Offering a ride: draft, then changed and published
await offer(1.2, { stop: true, draft: true });
const ride = newest();
assert.equal(sql(`SELECT status FROM public.rides WHERE id = '${ride}'`), 'DRAFT');
await d.goto(`${RM}/rides?tab=offered`);
await d.getByRole('link', { name: 'Edit' }).click();
await d.getByRole('heading', { name: 'Change your ride' }).waitFor();
for (const name of ['Continue to Schedule', 'Continue to Vehicle', 'Continue to Preferences', 'Review & Publish']) await d.getByRole('button', { name }).click();
await d.getByText(/Test Stop Tadepalli \(about/).first().waitFor();
await tick(d.getByRole('group', { name: 'Before you publish' }));
await snap(d, 'r-review');
await d.getByRole('button', { name: 'Publish Ride' }).click();
await d.getByRole('heading', { name: 'Changes published' }).waitFor();
assert.deepEqual([sql(`SELECT status || ' ' || seats_offered FROM public.rides WHERE id = '${ride}'`), newest()], ['PUBLISHED 2', ride]);
ok('a driver saves a draft with a stop, opens it again, and publishes the same ride');

// 2. Searching and booking
await m.goto(`${RM}/find`);
await choose(m, 'Pickup location', 'Test Gate');
await choose(m, 'Destination location', 'Test Station');
const date = m.locator('input[type=date]').first(); if (await date.count()) await date.fill(ist(1.2).slice(0, 10));
const time = m.locator('input[type=time]').first(); if (await time.count()) await time.fill(ist(1.2).slice(11, 16));
await m.getByRole('button', { name: 'Search Rides' }).click();
await m.getByRole('link', { name: /Ravi/ }).first().waitFor();
await snap(m, 'r-search');
await m.getByRole('link', { name: /Ravi/ }).first().click();
await m.getByRole('heading', { name: 'Request a seat' }).waitFor();
assert.equal(await m.getByText(plate).count(), 0);
await snap(m, 'r-ride');
for (let i = 0; i < 2; i += 1) await m.getByRole('button', { name: 'Continue' }).click();
await tick(m.getByRole('group', { name: 'Before you ask for a seat' }));
await snap(m, 'r-confirm');
await m.getByRole('button', { name: 'Send request' }).dblclick();
await m.waitForURL(/\/bookings\//);
const booking = bookingId(m);
assert.deepEqual([status(booking), sql(`SELECT count(*) FROM public.ride_bookings WHERE passenger_id = '${rider.id}'`), told(driver, 'RIDE_REQUEST')], ['REQUESTED', '1', '1']);
ok('a passenger finds the ride, does not see the full plate yet, and a double tap makes one request');
await d.goto(`${RM}/drive`);
await d.getByRole('button', { name: 'Accept' }).click();
await d.getByText('Passenger accepted').waitFor();
await m.reload();
await m.getByText(plate.replace(/^(..)(..)(..)(....)$/, '$1 $2 $3 $4')).waitFor();
assert.deepEqual([status(booking), told(rider, 'BOOKING_CONFIRMED')], ['CONFIRMED', '1']);
await snap(m, 'r-booked');
ok('the driver accepts; the passenger is told and now sees the number plate');

// 3. A ride with a passenger: only small changes
await d.goto(`${RM}/rides?tab=offered`);
await d.getByRole('link', { name: 'Edit' }).first().click();
await d.getByText('Someone has asked for a seat').waitFor();
await d.getByLabel(/Departure \(IST\)/).fill(ist(3).slice(0, 16));
await d.getByRole('button', { name: 'Save changes' }).click();
await d.getByRole('alert').waitFor();
await d.getByLabel(/Departure \(IST\)/).fill(ist(1.3).slice(0, 16));
await d.getByRole('button', { name: 'Save changes' }).click();
await d.waitForURL(/tab=offered/);
assert.equal(told(rider, 'RIDE_RESCHEDULED'), '1');
ok('with a passenger on board the time moves by a few minutes only, and the passenger is told');

// 4. Chat, live position, trip link
await m.goto(`${RM}/messages?with=${booking}`);
await m.getByLabel('Message', { exact: true }).fill('Test: I am at the gate');
await m.getByRole('button', { name: 'Send message' }).click();
await m.getByRole('log').getByText('Test: I am at the gate').waitFor();
await d.goto(`${RM}/messages?with=${booking}`);
await d.getByRole('log').getByText('Test: I am at the gate').waitFor();
await d.getByLabel('Message', { exact: true }).fill('Test: two minutes');
await d.getByRole('button', { name: 'Send message' }).click();
await m.reload();
await m.getByRole('log').getByText('Test: two minutes').waitFor();
await assert.rejects(stranger.rpc('send_ride_message', { p_booking_id: booking, p_body: 'hello' }));
assert.deepEqual((await stranger.client.from('ride_messages').select('id')).data, []);
ok('both people chat; a third member can neither read nor write');
await d.goto(`${RM}/bookings/${booking}`);
await d.getByRole('button', { name: 'I am on the way' }).click();
await d.getByText('Passenger told').first().waitFor();
await d.getByText(/You can share your position from/).waitFor();
await assert.rejects(driver.rpc('update_ride_location', { p_ride_id: ride, p_lat: 16.46, p_lon: 80.614, p_accuracy_meters: 12 }), /around an active ride/);
sql(`UPDATE public.rides SET departure_at = departure_at - interval '50 minutes', estimated_arrival_at = estimated_arrival_at - interval '50 minutes', agreed_departure_at = agreed_departure_at - interval '50 minutes' WHERE id = '${ride}'`); // time passes
await d.reload();
await d.getByRole('button', { name: 'Share my location' }).click();
await d.getByText(/^Live · updated/).waitFor({ timeout: 25000 }); // this backend has no live updates, so the page asks every 15 seconds
await m.goto(`${RM}/bookings/${booking}`);
await m.getByText(/The driver is on the way since/).waitFor();
await m.getByText(/^Live · updated/).waitFor();
assert.deepEqual((await stranger.client.from('ride_live_locations').select('*')).data ?? [], []);
await snap(m, 'r-live');
ok('the passenger sees the position that the driver sent, a third member sees nothing');
await m.getByRole('button', { name: 'Share trip' }).click();
await m.getByRole('button', { name: 'Make a trip link' }).click();
const link = await m.getByLabel('Your new link').inputValue();
await snap(m, 'r-share');
await m.keyboard.press('Escape');
const family = await (await browser.newContext(phone)).newPage();
await watch(family);
await family.goto(`${SITE}/ridemate`); // the public page, without an account and without a refused call
await family.getByRole('heading', { level: 1 }).waitFor();
await family.waitForLoadState('networkidle');
await family.goto(link);
await family.getByRole('heading', { name: /Meera.s trip/ }).waitFor();
await family.getByText(/No position is shared/).waitFor(); // the driver is still on the way from home
assert.equal(await family.getByText(/Testrider|Testdriver|900\d{7}/).count(), 0);
assert.equal(sql(`SELECT count(*) FROM public.ride_trip_shares WHERE token_hash::text LIKE '%${link.split('#')[1]}%'`), '0');
await snap(family, 'r-family');
ok('family opens the trip link without an account and sees first names only, not where the driver comes from; the database holds no usable link');

// 5. Start code, ride, end
await d.getByRole('button', { name: 'I have arrived' }).click();
await d.getByLabel('6-digit start code').waitFor();
await m.reload();
await m.getByRole('button', { name: 'Show start code' }).click();
const code = (await m.locator('p.text-4xl').innerText()).replace(/\D/g, '');
assert.match(code, /^\d{6}$/);
await d.getByLabel('6-digit start code').fill(code === '000000' ? '111111' : '000000');
await d.getByRole('button', { name: 'Start ride' }).click();
await d.getByText(/code/i).first().waitFor();
await d.waitForTimeout(400);
assert.equal(status(booking), 'DRIVER_ARRIVED');
await d.getByLabel('6-digit start code').fill(code);
await d.getByRole('button', { name: 'Start ride' }).click();
await d.getByRole('button', { name: /Complete ride/ }).waitFor();
assert.deepEqual([status(booking), sql(`SELECT status FROM public.rides WHERE id = '${ride}'`)], ['IN_PROGRESS', 'IN_PROGRESS']);
await family.reload();
await family.getByText('Where the vehicle is').waitFor();
await snap(family, 'r-family-live');
await d.getByRole('button', { name: /Complete ride/ }).click();
await d.getByRole('button', { name: 'Yes, complete the ride' }).click();
await d.getByText(/How was the ride with/).waitFor();
assert.deepEqual([status(booking), sql(`SELECT count(*) FROM public.ride_live_locations WHERE ride_id = '${ride}'`)], ['COMPLETED', '0']);
ok('a wrong code does not start the ride, the right one does; after the ride no position is kept');
await family.reload();
await family.getByText(/The trip is over/).waitFor();
assert.equal(await family.getByText('Where the vehicle is').count(), 0);
await m.reload();
await m.getByRole('radio', { name: '5 stars' }).click();
await m.getByLabel('Comment').fill('Test review: on time');
await m.getByRole('button', { name: 'Save review' }).click();
await m.getByText('Thank you for your review').waitFor();
await m.goto(`${RM}/rides?tab=history`);
await m.getByText('Completed').first().waitFor();
await snap(m, 'r-history');
ok('the passenger rates the ride and finds it in the history; the trip link shows that it is over');

// 6. A passenger asks, a driver offers a seat with a meeting point, the passenger takes it
await m.goto(`${RM}/request`);
await choose(m, 'Pickup location', 'Test Gate');
await choose(m, 'Destination location', 'Test Station');
await m.getByRole('button', { name: 'Continue to Schedule' }).click();
await m.getByLabel('Journey Date (IST)').fill(ist(30).slice(0, 10));
await m.getByLabel('Leave at (IST)').fill(ist(30).slice(11, 16));
await m.getByRole('button', { name: 'Continue to Preferences' }).click();
await m.getByLabel('Longest walk to the pickup').selectOption('5000');
await m.getByRole('button', { name: 'Review Request' }).click();
await m.getByRole('checkbox').check();
await m.getByRole('button', { name: 'Submit Ride Request' }).click();
await m.getByRole('heading', { name: 'Ride Request Submitted' }).waitFor();
await offer(30.2);
const second = newest();
await d.goto(`${RM}/rides?tab=offered`);
await d.getByRole('button', { name: 'Find passengers' }).first().click();
await d.getByRole('button', { name: 'Suggest a meeting point' }).click();
await choose(d, 'Suggested pickup', 'Test Stop');
await d.getByLabel(/Note \(optional\)/).fill('Test: next to the tea stall');
await d.getByRole('button', { name: 'Send offer' }).click();
await d.getByRole('alert').getByText(/within 1 km of your route/).waitFor();
await choose(d, 'Suggested pickup', 'Test Corner');
await snap(d, 'r-suggest');
await d.getByRole('button', { name: 'Send offer' }).click();
await d.getByText(/has been told about your ride/).waitFor();
await m.goto(`${RM}/notifications`);
await m.getByRole('link', { name: /driver|offer|seat/i }).filter({ hasText: /\(new\)/ }).first().click();
await m.waitForURL(/\/request/);
await m.getByText(/Test Corner Undavalli/).first().waitFor();
await snap(m, 'r-offer');
await m.getByRole('button', { name: 'Take this seat' }).click();
await tick(m.getByRole('dialog'));
await m.getByRole('dialog').getByRole('button', { name: 'Take this seat' }).click();
await m.waitForURL(/\/bookings\//);
const taken = bookingId(m);
assert.deepEqual([status(taken), sql(`SELECT pickup_name FROM public.ride_bookings WHERE id = '${taken}'`), sql(`SELECT status FROM public.ride_passenger_requests WHERE passenger_id = '${rider.id}'`), told(driver, 'INVITE_ACCEPTED'), sql(`SELECT ride_id FROM public.ride_bookings WHERE id = '${taken}'`)],
  ['CONFIRMED', 'Test Corner Undavalli', 'MATCHED', '1', second]);
ok('a request, an offer with a meeting point and one tap give a confirmed seat at that point');

// 7. A cancelled booking, a dispute, and the decision of a reviewer
await d.goto(`${RM}/bookings/${taken}`);
await d.getByRole('button', { name: 'Cancel this booking' }).click();
await d.getByRole('dialog').getByLabel(/Why are you cancelling/).fill('Test: the car is being repaired');
await d.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
await d.getByText('Booking cancelled').waitFor();
await m.reload();
await m.getByText('Test: the car is being repaired').first().waitFor();
await m.getByRole('button', { name: 'This result is wrong' }).click();
await m.getByRole('dialog').getByLabel('What happened?').fill('Test: the driver asked me to say this');
await tick(m.getByRole('dialog'));
await m.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
await m.getByText('We are checking this booking').waitFor();
const desk = await signedIn(reviewer, { viewport: { width: 1440, height: 900 } });
await desk.goto(`${SITE}/admin/ridemate?section=reports`);
const report = desk.locator('article').filter({ hasText: 'Test: the driver asked me to say this' });
await report.getByRole('button', { name: 'Decide' }).click();
await desk.getByLabel(/How did you find out/).fill('Test: spoke to both people');
await snap(desk, 'r-decide');
await desk.getByRole('button', { name: 'Save decision' }).click();
await desk.getByText('Both people were told').waitFor();
assert.deepEqual([status(taken), told(rider, 'BOOKING_DISPUTE_CLOSED'), told(driver, 'BOOKING_DISPUTE_CLOSED'), sql(`SELECT count(*) FROM public.ride_admin_audit WHERE actor_id = '${reviewer.id}' AND action = 'RESOLVE_DISPUTE'`)], ['CANCELLED_BY_DRIVER', '1', '1', '1']);
ok('a person can question the result; the reviewer decides, both are told, and the audit log has it');

// 8. A complaint with evidence, fraud assistance, a decision about the account, and an appeal
sql('UPDATE public.ride_feature_flags SET fraud_assistance_enabled = true');
const docs = await specimens();
const paper = await docs.scan('Payment record of a test'); await docs.close();
await m.goto(`${RM}/bookings/${taken}`);
await m.getByRole('button', { name: /Report/ }).first().click();
const sheet = m.getByRole('dialog');
await sheet.getByLabel('What happened?').selectOption('fraud');
await sheet.getByLabel(/^Details/).fill('Test: the driver took 900 rupees outside the website');
await sheet.getByLabel(/^Evidence/).setInputFiles({ name: 'record.pdf', mimeType: 'application/pdf', buffer: paper.bytes });
await sheet.getByRole('checkbox', { name: /What I write is true/ }).check();
await snap(m, 'r-complaint');
await sheet.getByRole('button', { name: 'Send complaint' }).click();
await sheet.getByText('Complaint saved').waitFor();
const complaint = sql(`SELECT id FROM public.ride_safety_reports WHERE reporter_id = '${rider.id}' AND category = 'fraud'`);
assert.equal(sql(`SELECT count(*) FROM public.ride_report_evidence e JOIN storage.objects o ON o.name = e.file_path AND o.bucket_id = 'ridemate-evidence' WHERE e.report_id = '${complaint}'`), '1');
await m.goto(`${RM}/safety#complaints`);
await m.getByRole('button', { name: 'Ask for fraud assistance' }).click();
await m.getByLabel(/How much did you lose/).fill('900');
await m.getByLabel(/How did it happen/).fill('Test: paid in cash, nothing came back');
await m.getByRole('button', { name: 'Send request' }).click();
await m.getByText(/Request for assistance .* is being checked/).waitFor();
await snap(m, 'r-safety');
await desk.goto(`${SITE}/admin/ridemate?section=reports`);
const fraud = desk.locator('article').filter({ hasText: 'took 900 rupees' });
const [tab] = await Promise.all([desk.waitForEvent('popup'), fraud.getByRole('button', { name: 'PDF 1' }).click()]);
await tab.close();
assert.equal(sql(`SELECT count(*) FROM public.ride_admin_audit WHERE actor_id = '${reviewer.id}' AND action = 'OPEN_EVIDENCE'`), '1');
await desk.goto(`${SITE}/admin/ridemate?section=claims`);
await desk.locator('article').filter({ hasText: sql(`SELECT claim_reference FROM public.ride_fraud_claims WHERE report_id = '${complaint}'`) }).getByRole('button', { name: 'Approve', exact: true }).click();
await desk.getByLabel(/^Checked loss/).fill('900');
await desk.getByLabel(/^Already refunded/).fill('200');
await desk.getByLabel(/^Assistance/).fill('700');
await desk.getByLabel(/Explain the decision/).fill('Test: the record shows it');
await snap(desk, 'r-claim');
await desk.getByRole('button', { name: 'Save decision' }).click();
await desk.getByRole('button', { name: 'I have paid it' }).first().waitFor();
assert.equal(sql(`SELECT status || ' ' || approved_paise FROM public.ride_fraud_claims WHERE report_id = '${complaint}'`), 'APPROVED 70000');
ok('a complaint goes in with a file; only a reviewer opens it, and assistance stays within the open loss');

await desk.goto(`${SITE}/admin/ridemate?section=reports`);
await desk.locator('article').filter({ hasText: 'took 900 rupees' }).getByRole('button', { name: /^Open Ravi/ }).click();
await desk.getByRole('button', { name: 'Take a decision' }).click();
await desk.getByLabel(/^Decision/).selectOption('publishing_restriction');
await desk.getByLabel(/^For how many days/).fill('10');
await desk.getByLabel(/^Reason, the member/).fill('Test: money taken outside the website');
await desk.getByLabel(/^Evidence, only/).fill('Test: record sent by the passenger');
await desk.getByRole('button', { name: 'Continue' }).click();
await desk.getByRole('button', { name: 'Save decision' }).click();
await desk.getByText('Test: record sent by the passenger').waitFor();
await snap(desk, 'r-member');
await d.goto(`${RM}/safety#decisions`);
await d.getByText('Test: money taken outside the website').waitFor();
assert.equal(await d.getByText('Test: record sent by the passenger').count(), 0);
await d.getByRole('button', { name: 'Ask us to look again' }).click();
await d.getByLabel('What should we know?').fill('Test: it was the toll that we shared');
await d.getByRole('button', { name: 'Send', exact: true }).click();
await d.getByText('We are looking at it again.').waitFor();
const desk2 = await signedIn(await person('Second Reviewer', 'reviewer'), { viewport: { width: 1440, height: 900 } });
await desk.goto(`${SITE}/admin/ridemate?section=appeals`);
await desk.getByRole('button', { name: 'Change the decision' }).click();
await desk.getByLabel('Answer to the member').fill('Test: you are right');
await desk.getByRole('button', { name: 'Change it' }).click();
await desk.getByText(/Someone else has to look at your decision/).waitFor(); // nobody judges their own decision while there is someone else
await desk2.goto(`${SITE}/admin/ridemate?section=appeals`);
await desk2.getByRole('button', { name: 'Change the decision' }).click();
await desk2.getByLabel('Answer to the member').fill('Test: you are right');
await desk2.getByRole('button', { name: 'Change it' }).click();
await desk2.getByText('Nobody is waiting for an answer.').waitFor();
await d.reload();
await d.getByText(/We changed the decision/).waitFor();
ok('a restriction has a reason and an end, the member can ask again, and another reviewer changes it');

// 9. The legal basis is taken back: the switches go off by themselves
await desk.goto(`${SITE}/admin/ridemate?section=legal`);
await desk.locator('li').filter({ hasText: 'State licence or written legal opinion' }).getByRole('button', { name: 'Take back' }).first().click();
await desk.getByLabel(/What changed/).fill('Test: the licence has ended today');
await desk.getByRole('button', { name: 'Take it back' }).click();
await desk.getByText(/Switched off:/).waitFor();
await snap(desk, 'r-legal');
assert.equal(sql('SELECT public_rides_enabled FROM public.ride_feature_flags'), 'f');
assert.throws(() => sql("SELECT private.require_ride_flag('bookings_enabled')")); // bookings stop with it
ok('without the legal basis on record, rides switch off and no seat can be booked');

// 10. Everything closed again: nothing works any more
sql('UPDATE public.ride_feature_flags SET public_rides_enabled = false, bookings_enabled = false, chat_enabled = false, live_location_enabled = false, fraud_assistance_enabled = false');
sql("UPDATE public.ride_regions SET is_enabled = false");
await m.goto(`${RM}/find`);
await m.getByRole('heading').first().waitFor();
assert.equal(await m.getByRole('button', { name: 'Search Rides' }).count(), 0);
await assert.rejects(driver.rpc('publish_ride', { p_ride_id: second }));
ok('with the switches off, the pages say so and the server refuses');
assert.deepEqual([faults, refused], [[], ['update_ride', 'invite_ride_request', 'decide_ride_appeal']]); // moved by hours, a place off the route, and an appeal against the reviewer's own decision
await browser.close();
console.log(`Ride journey ${run} passed on the private backend`);
