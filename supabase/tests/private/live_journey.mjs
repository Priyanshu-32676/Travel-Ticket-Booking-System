// Two people on two phones-in-a-browser, with the real live updates (WebSocket) and nobody reloading a page:
// chat, position, arrival, lost network on both sides, blocked GPS, trip links, and a third member who listens in.
// Honest limit: the position is set by the browser. This is not a drive, not a real GPS, and not a real phone in a pocket.
//   Start as described in browser_journey.mjs, then: node supabase/tests/private/live_journey.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, devices } from 'playwright';
import { licence, memberPapers, vehiclePapers } from '../ridemate_bootstrap.mjs';
import { PASSWORD, accept, legalBasis, person, sql } from './world.mjs';

const SITE = process.env.SITE || 'http://localhost:5188';
const RM = `${SITE}/customer/ridemate`;
const ok = (m) => console.log(`PASS: ${m}`);
const [driver, rider, stranger, reviewer] = await Promise.all([person('Ravi Livedriver'), person('Meera Liverider'), person('Omar Livestranger'), person('Live Reviewer', 'reviewer')]);
for (const p of [driver, rider, stranger]) {
  await accept(p, 'join');
  sql(`INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, terms_accepted_at, terms_version, privacy_consent_at) VALUES ('${p.id}', '${p.name.split(' ')[0]}', 'active', 'approved', now(), now(), 'v1', now())`);
  sql(memberPapers(p.id));
}
await accept(driver, 'vehicle');
const car = sql(`INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status) VALUES ('${driver.id}', 'sedan', 'Test', 'Sedan', 'AP39LV${String(Math.floor(Math.random() * 9000) + 1000)}', 'White', 'Petrol', 5, 'approved') RETURNING id`).split('\n')[0];
await accept(driver, 'driver');
sql(licence(driver.id)); sql(vehiclePapers(driver.id, car));
legalBasis();
sql('UPDATE public.ride_feature_flags SET membership_enabled = true, public_rides_enabled = true, bookings_enabled = true, chat_enabled = true, live_location_enabled = true, payments_enabled = false');
const [ride, booking] = [randomUUID(), randomUUID()];
// A ride that starts in ten minutes, already agreed. How people get here is what ride_journey.mjs proves.
sql(`BEGIN; SET LOCAL session_replication_role = replica;
  INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, seats_offered, status, payment_mode, contribution_paise)
    VALUES ('${ride}', '${driver.id}', '${car}', 'Test Gate', 'Test Gate', 16.4419, 80.6226, 'Test Station', 'Test Station', 16.5186, 80.6198, now() + interval '10 minutes', now() + interval '40 minutes', 2, 'PUBLISHED', 'test', 0);
  INSERT INTO public.ride_bookings (id, ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, status, idempotency_key, expires_at)
    VALUES ('${booking}', '${ride}', '${rider.id}', 1, 'Test Gate', 16.4419, 80.6226, 'Test Station', 16.5186, 80.6198, 0, 1, 'CONFIRMED', gen_random_uuid(), now() + interval '1 day'); COMMIT;`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const faults = [], loads = new Map();
async function signedIn(who) {
  const context = await browser.newContext({ ...devices['Pixel 7'], geolocation: { latitude: 16.46, longitude: 80.614, accuracy: 12 }, permissions: ['geolocation'] });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => faults.push(e.message));
  page.on('load', () => loads.set(page, (loads.get(page) ?? 0) + 1));
  await page.route('**/functions/v1/ridemate_geo', (r) => r.fulfill({ json: { route: { distanceMeters: 9400, durationSeconds: 1200, coordinates: Array.from({ length: 11 }, (_, i) => [16.4419 + i * 0.00767, 80.6226 - i * 0.00028]) } }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
  await page.goto(`${SITE}/login`);
  await page.getByLabel(/e-?mail/i).first().fill(who.email);
  await page.getByLabel(/^password/i).first().fill(PASSWORD);
  await page.getByRole('button', { name: /^(log ?in|sign ?in)/i }).last().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  return page;
}
const [d, m, o] = await Promise.all([signedIn(driver), signedIn(rider), signedIn(stranger)]);
const since = async (act, see) => { const t = Date.now(); await act(); await see(); return Date.now() - t; };
const say = async (page, text) => { await page.getByLabel('Message', { exact: true }).fill(text); await page.getByRole('button', { name: 'Send message' }).click(); };

// The third member asks the live service directly for everything of this ride.
const overheard = [];
const spy = stranger.client.channel('spy').on('postgres_changes', { event: '*', schema: 'public', table: 'ride_messages' }, (e) => overheard.push(e))
  .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_live_locations' }, (e) => overheard.push(e)).on('postgres_changes', { event: '*', schema: 'public', table: 'ride_notifications' }, (e) => overheard.push(e));
await new Promise((done, fail) => { const t = setTimeout(() => fail(new Error('no live service')), 15000); spy.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); done(); } }); });

// 1. Chat
await Promise.all([d, m].map((p) => p.goto(`${RM}/messages?with=${booking}`)));
await Promise.all([d, m].map((p) => p.getByRole('log').waitFor()));
await Promise.all([d, m].map((p) => p.getByText(/Reconnecting/).waitFor({ state: 'detached' })));
await m.waitForTimeout(1500);
const before = loads.get(m);
const times = [];
for (const [from, to, text] of [[d, m, 'Test: two minutes'], [m, d, 'Test: at the gate'], [d, m, 'Test: white car']]) times.push(await since(() => say(from, text), () => to.getByRole('log').getByText(text).waitFor()));
assert.equal(loads.get(m), before);
ok(`chat arrives on the other phone without a reload (${times.join(', ')} ms)`);
await m.context().setOffline(true);
await m.getByText(/Reconnecting/).waitFor({ timeout: 5000 });
await say(d, 'Test: sent while you were away');
await m.context().setOffline(false);
await m.getByRole('log').getByText('Test: sent while you were away').waitFor({ timeout: 25000 });
await m.getByText(/Reconnecting/).waitFor({ state: 'detached', timeout: 45000 });
ok('a phone without network says so, and gets what it missed when the network is back');

// 2. Position
await Promise.all([d, m].map((p) => p.goto(`${RM}/bookings/${booking}`)));
await m.getByText('The driver is not sharing a position.').waitFor();
await Promise.all([d, m].map((p) => p.getByText('Reconnecting…').waitFor({ state: 'detached' })));
await d.waitForTimeout(1500);
const live = await since(() => d.getByRole('button', { name: 'Share my location' }).click(), () => m.getByText(/^Live · updated/).waitFor());
const away = () => m.locator('dt:text-is("Distance to pickup") + dd').innerText();
const far = await away();
const stored = () => sql(`SELECT round(lat::numeric, 4) || ' ' || accuracy_meters FROM public.ride_live_locations WHERE ride_id = '${ride}'`);
await d.waitForTimeout(10500);
await d.context().setGeolocation({ latitude: 16.4425, longitude: 80.6224, accuracy: 85 });
await m.getByText('about 85 m').waitFor({ timeout: 15000 });
assert.notEqual(await away(), far);
assert.equal(stored(), '16.4425 85');
ok(`the passenger sees the position (${live} ms), then the next one with its distance and how exact it is`);
// The driver waits at the pickup: the phone reports no movement, but the page stays live.
const first = sql(`SELECT updated_at FROM public.ride_live_locations WHERE ride_id = '${ride}'`);
await d.waitForTimeout(45000);
assert.equal(sql(`SELECT updated_at > '${first}' AND updated_at > now() - interval '40 seconds' FROM public.ride_live_locations WHERE ride_id = '${ride}'`), 't');
assert.equal(await m.getByText(/^Live · updated/).count(), 1);
ok('a driver who stands still stays live');

// 3. The driver loses the network: old positions are shown as old
await d.context().setOffline(true);
await d.getByText(/No connection\. Your position is sent again/).waitFor({ timeout: 35000 });
sql(`UPDATE public.ride_live_locations SET updated_at = now() - interval '2 minutes' WHERE ride_id = '${ride}'`); // two minutes pass
await m.getByText(/^Not live · last seen/).waitFor();
await d.context().setOffline(false);
await m.getByText(/^Live · updated/).waitFor({ timeout: 35000 });
await d.getByText(/No connection\. Your position/).waitFor({ state: 'detached' });
ok('without network the passenger sees "Not live"; when it is back the position goes on by itself');

// 4. Arrival, trip links
const arrived = await since(() => d.getByRole('button', { name: 'I have arrived' }).click(), () => m.getByRole('button', { name: 'Show start code' }).waitFor());
await m.getByRole('button', { name: 'Share trip' }).click();
await m.getByRole('button', { name: 'Make a trip link' }).click();
const link = await m.getByLabel('Your new link').inputValue();
const family = await (await browser.newContext(devices['iPhone 13'])).newPage();
family.setDefaultTimeout(9000);
await family.goto(link);
await family.getByText('Where the vehicle is').waitFor();
await m.getByRole('list', { name: 'Working links' }).getByRole('button').first().click();
await m.getByRole('button', { name: 'Stop link' }).click();
await m.getByText('Link stopped').waitFor();
await family.reload();
await family.getByText(/ended|not work|no longer|stopped/i).first().waitFor();
assert.equal(await family.getByText('Where the vehicle is').count(), 0);
await m.getByRole('button', { name: 'Make a trip link' }).click();
await m.waitForFunction((old) => { const i = [...document.querySelectorAll('input[readonly]')].find((x) => x.value.includes('/trip#')); return i && i.value !== old; }, link);
const second = await m.getByLabel('Your new link').inputValue();
await family.goto('about:blank'); await family.goto(second);
await family.getByText('Where the vehicle is').waitFor();
sql(`UPDATE public.ride_trip_shares SET expires_at = now() - interval '1 minute' WHERE booking_id = '${booking}'`);
await family.reload();
await family.getByText(/ended|not work|no longer|stopped/i).first().waitFor();
await family.goto('about:blank'); await family.goto(`${SITE}/trip#${'0'.repeat(64)}`);
await family.getByText(/ended|not work|no longer|stopped/i).first().waitFor();
await m.keyboard.press('Escape');
ok(`arrival shows at once on the other phone (${arrived} ms); a stopped, an expired and an invented trip link show nothing`);

// 5. Blocked GPS
await d.getByRole('button', { name: 'Stop sharing' }).click();
await m.getByText('The driver is not sharing a position.').waitFor();
await d.context().clearPermissions();
await d.getByRole('button', { name: 'Share my location' }).click();
await d.getByText(/Location is blocked for this site/).waitFor({ timeout: 35000 });
await d.getByRole('button', { name: 'Share my location' }).waitFor();
ok('"Stop sharing" removes the position at once; a blocked GPS is explained and nothing is sent');

// 6. The third member
await o.goto(`${RM}/bookings/${booking}`);
await o.getByText('Booking unavailable').waitFor();
for (const [fn, args] of [['update_ride_location', { p_ride_id: ride, p_lat: 16.46, p_lon: 80.614, p_accuracy_meters: 5 }], ['create_ride_trip_share', { p_booking_id: booking }], ['get_ride_messages', { p_booking_id: booking }]]) {
  const r = await stranger.client.rpc(fn, args);
  assert.ok(r.error || (Array.isArray(r.data) && !r.data.length), `${fn} answered a stranger`);
}
assert.deepEqual(overheard, []);
ok('a third member who listens to the live service hears nothing, and cannot open the booking, send a position or make a link');
await stranger.client.removeAllChannels();
assert.deepEqual(faults, []);
await browser.close();
console.log('All live checks passed.');
process.exit(0);
