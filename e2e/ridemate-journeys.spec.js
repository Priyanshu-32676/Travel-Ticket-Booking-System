import { test, expect } from '@playwright/test';
import jsQR from 'jsqr';
import { TOKEN, adminSample, flagsOff, flagsOn, sample, signIn, track, useBackend } from './support/ridemate';

const P = '/customer/ridemate';
const phone = { width: 390, height: 844 };

async function start(page, { data = sample(), flags = flagsOn, size = phone } = {}) {
  await page.setViewportSize(size);
  data.flags = flags;
  const calls = await useBackend(page, data);
  await signIn(page);
  return (name) => calls.filter((c) => c.name === name).map((c) => c.body);
}
// On a phone the place opens its own screen first, and the next empty one opens by itself.
async function choose(page, label, text, option) {
  const sheet = page.getByRole('dialog', { name: label });
  const line = page.getByRole('button', { name: new RegExp(`^${label}: `) });
  await expect(sheet.or(line).or(page.getByRole('combobox', { name: label })).first()).toBeVisible();
  // The screen of the next place may still be on its way, and then it covers the line.
  if (await line.isVisible()) await expect(async () => { if (!(await sheet.isVisible())) await line.click({ timeout: 700 }); await expect(sheet).toBeVisible({ timeout: 700 }); }).toPass({ timeout: 15000 });
  await page.getByRole('combobox', { name: label }).fill(text);
  await page.getByRole('option', { name: option }).first().click();
}

test('search, look at a ride, choose seats and send one booking request', async ({ page }) => {
  const sent = await start(page);
  await page.goto(`${P}/find`);
  await choose(page, 'Pickup location', 'KL Univ', /KL University/);
  await choose(page, 'Destination location', 'Vijayawada', /Vijayawada/);
  await page.getByRole('button', { name: 'Find a ride', exact: true }).click();
  await page.getByRole('link', { name: /Arjun/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Request a seat' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('alert')).toContainText('confirm every point');
  expect(sent('request_ride_booking')).toHaveLength(0);
  for (const box of await page.getByRole('checkbox').all()) { await expect(box).not.toBeChecked(); await box.check(); }
  await page.getByRole('button', { name: 'Send request' }).dblclick();
  await expect(page).toHaveURL(/\/bookings\/b3$/);
  expect(sent('request_ride_booking')).toHaveLength(1);
});

test('filters open as a sheet on a phone, and Escape closes it', async ({ page }) => {
  await start(page);
  await page.goto(`${P}/find`);
  await choose(page, 'Pickup location', 'KL Univ', /KL University/);
  await choose(page, 'Destination location', 'Vijayawada', /Vijayawada/);
  await page.getByRole('button', { name: 'Find a ride', exact: true }).click();
  await expect(page.getByRole('link', { name: /Arjun/ }).first()).toBeVisible();
  const before = await page.locator('main li a[href*="/rides/"]').count();
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await sheet.getByRole('group', { name: 'Vehicle Type' }).getByText('Car', { exact: true }).click();
  await expect(sheet.getByRole('radio', { name: 'Car', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible();
  expect(await page.locator('main li a[href*="/rides/"]').count()).toBeLessThan(before);
  await page.getByRole('button', { name: 'Map' }).click();
  await expect(page.locator('.leaflet-container').first()).toBeVisible();
});

test('a message that did not go out stays on the screen and can be sent again', async ({ page }) => {
  const data = sample();
  let fail = true;
  data.rpc.send_ride_message = () => (fail ? { fail: 'RATE_LIMITED: Please wait a moment' } : { id: 'g9' });
  const sent = await start(page, { data });
  await page.goto(`${P}/messages?with=b1`);
  await page.getByLabel('Message', { exact: true }).fill('I am near the gate');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText(/Not sent\. Please wait a moment/)).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByText(/Not sent/)).toBeHidden();
  await expect.poll(() => sent('send_ride_message').length).toBe(2);
});

test('an active ride shows the last real position, and says when it is old', async ({ page }) => {
  const data = sample();
  await start(page, { data });
  await page.goto(`${P}/bookings/b1`);
  await expect(page.getByText(/^Live · updated/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
  data.rpc.get_ride_track = track({ age: 600 });
  await page.reload();
  await expect(page.getByText(/^Not live · last seen/)).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText(/offline/i).first()).toBeVisible();
});

test('while rides are closed every page says so and nothing is searched', async ({ page }) => {
  const sent = await start(page, { flags: flagsOff });
  for (const path of ['find', 'offer', 'request']) {
    await page.goto(`${P}/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/not open/i);
    await expect(page.getByRole('combobox', { name: 'Pickup location' })).toHaveCount(0);
  }
  await page.goto('/ridemate');
  await expect(page.getByText(/Registration is open/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toHaveCount(0);
  expect(sent('get_matching_rides')).toHaveLength(0);
});

test('drivers and passengers have their own dashboard and navigation', async ({ page }) => {
  const sent = await start(page);
  await page.goto(P);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello');
  await page.getByRole('group', { name: 'Use RideMate as' }).getByRole('link', { name: 'Driver' }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drive and share');
  await expect(page.getByRole('button', { name: /^Offer/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Accept' }).first().click();
  await expect.poll(() => sent('respond_ride_booking').length).toBe(1);
});

test('a reviewer opens a document, rejects it with a written reason', async ({ page }) => {
  const sent = await start(page, { data: adminSample(), size: { width: 1366, height: 850 } });
  await page.goto('/admin/ridemate?section=driver');
  await page.getByRole('row', { name: /Driving Licence/ }).getByRole('button', { name: 'Check' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ravi Kumar' });
  await expect(sheet.getByRole('img', { name: /Driving Licence/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Reject', exact: true }).click();
  const question = page.getByRole('dialog', { name: 'Reject this document?' });
  await expect(question.getByRole('button', { name: 'Reject' })).toBeDisabled();
  await question.getByLabel(/^Reason/).fill('The end date cannot be read');
  await question.getByRole('button', { name: 'Reject' }).click();
  await expect.poll(() => sent('review_ride_document')).toEqual([{ p_document_id: 'doc-10', p_decision: 'rejected', p_rejection_reason: 'The end date cannot be read', p_valid_until: null }]);
});

test('a customer cannot open the RideMate administration', async ({ page }) => {
  await start(page);
  await page.goto('/admin/ridemate');
  await expect(page).not.toHaveURL(/\/admin/);
});

test('a driver opens a published ride, changes it and publishes it again', async ({ page }) => {
  const sent = await start(page);
  await page.goto(`${P}/rides?tab=offered`);
  await page.locator('article', { hasText: 'RM-A2' }).getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Change your ride' })).toBeVisible();
  for (const name of ['Continue to Schedule', 'Continue to Vehicle', 'Continue to Preferences', 'Review & Publish']) await page.getByRole('button', { name }).click();
  for (const box of await page.getByRole('group', { name: 'Before you publish' }).getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Save and publish' }).click();
  await expect(page.getByRole('heading', { name: 'Changes published' })).toBeVisible();
  expect(sent('reopen_ride')).toEqual([{ p_ride_id: 'a2' }]);
  expect(sent('change_ride_draft')[0].p_changes).toMatchObject({ vehicle_id: 'veh-1', seats: 2 });
  expect(sent('create_ride')).toHaveLength(0);
});

test('a ride with passengers can only change what was not promised', async ({ page }) => {
  const sent = await start(page);
  await page.goto(`${P}/rides?tab=offered`);
  await page.locator('article', { hasText: 'RM-A1' }).getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByText('Someone has asked for a seat')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Pickup location' })).toHaveCount(0);
  await page.getByLabel(/Notes for passengers/).fill('I wait at gate 2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/tab=offered/);
  expect(sent('update_ride')[0]).toMatchObject({ p_ride_id: 'a1', p_departure_at: null, p_notes: 'I wait at gate 2' });
});

test('a passenger takes an offered seat, and a driver suggests a meeting point', async ({ page }) => {
  const sent = await start(page);
  await page.goto(`${P}/request#request-q1`);
  await expect(page.getByText('Tadepalli bus stop, 400 m from yours').or(page.getByText('Tadepalli bus stop, 350 m from yours'))).toBeVisible();
  await page.getByRole('button', { name: 'Take this seat' }).click();
  for (const box of await page.getByRole('dialog').getByRole('checkbox').all()) await box.check();
  await page.getByRole('dialog').getByRole('button', { name: 'Take this seat' }).dblclick();
  await expect(page).toHaveURL(/\/bookings\/b2$/);
  expect(sent('accept_ride_invite')).toHaveLength(1);

  await page.goto(`${P}/rides?tab=offered`);
  await page.locator('article', { hasText: 'RM-A2' }).getByRole('button', { name: 'Find passengers' }).click();
  await page.getByRole('button', { name: 'Suggest a meeting point' }).click();
  await choose(page, 'Suggested pickup', 'Vijayawada', /Vijayawada/);
  await page.getByLabel(/Note \(optional\)/).fill('Near the ticket counter');
  await page.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.getByText(/has been told about your ride/)).toBeVisible();
  expect(sent('invite_ride_request')[0].p_suggest).toMatchObject({ pickup: { lat: 16.5186 }, drop: null, note: 'Near the ticket counter' });
});

test('a shared trip opens without an account and an ended link says so', async ({ page }) => {
  await page.setViewportSize(phone);
  const calls = await useBackend(page, sample());
  await page.goto(`/trip#${TOKEN}`);
  await expect(page.getByRole('heading', { name: /Priya.s trip/ })).toBeVisible();
  await expect(page.getByText('AP 39 GH 7890')).toBeVisible();
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.name)).toEqual(expect.arrayContaining(['get_shared_ride_trip']));
  await page.goto('/');
  await page.goto(`/trip#${'0'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'This trip link does not work' })).toBeVisible();
});

test('communities say honestly that they are not open', async ({ page }) => {
  const data = sample();
  data.rpc.get_ride_communities = { enabled: false, communities: [] };
  await start(page, { data, flags: { ...flagsOn, college_rides_enabled: false } });
  await page.goto(`${P}/account#communities`);
  await expect(page.getByText(/Not open yet.*No college is a partner today/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask to join' })).toHaveCount(0);
});

test('nearby rides ask for the position once and can look in a wider circle', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 16.4419, longitude: 80.6226 });
  const sent = await start(page);
  await page.goto(P);
  const near = page.getByRole('region', { name: 'Rides starting near you' });
  expect(sent('get_nearby_rides')).toHaveLength(0);
  await near.getByRole('button', { name: 'Show rides near me' }).click();
  await expect(near.getByRole('link', { name: /Arjun/ })).toBeVisible();
  await near.getByLabel('Within').selectOption('25');
  await expect(near.getByRole('link', { name: /Arjun/ })).toBeVisible();
  expect(sent('get_nearby_rides').map((b) => b.p_radius_meters)).toEqual([10000, 25000]);
});

test('notices: all are marked as read at once, and a member chooses what to receive', async ({ page }) => {
  const data = sample();
  data.rpc.set_my_ride_notice_setting = (a) => ({ ...data.rpc.get_my_ride_notice_settings, [a.p_name]: a.p_on });
  const sent = await start(page, { data });
  await page.goto(`${P}/notifications`);
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect.poll(() => sent('mark_all_ride_notices_read').length).toBe(1);
  await page.getByRole('button', { name: 'Settings' }).click();
  const sheet = page.getByRole('dialog', { name: 'Notification settings' });
  await sheet.getByRole('switch', { name: 'Offers and news' }).click();
  await expect(sheet.getByRole('switch', { name: 'Offers and news' })).toBeChecked();
  expect(sent('set_my_ride_notice_setting')).toEqual([{ p_name: 'promotions', p_on: true }]);
  expect(sent('save_ride_push_device')).toHaveLength(0); // a device is saved only after its own button
});

test('a passenger says that the driver did not come, only after the waiting time', async ({ page }) => {
  const data = sample();
  const all = data.rpc.get_my_ride_bookings;
  let late = 0.1;
  data.rpc.get_my_ride_bookings = (a) => all(a).map((b) => (b.id === 'b2' ? { ...b, departure_at: new Date(Date.now() - late * 3600000).toISOString() } : b));
  const sent = await start(page, { data });
  await page.goto(`${P}/bookings/b2`);
  await expect(page.getByRole('button', { name: 'Share trip' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'The driver did not come' })).toHaveCount(0);
  late = 0.5;
  await page.reload();
  await page.getByRole('button', { name: 'The driver did not come' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'The driver did not come' }).click();
  await expect.poll(() => sent('report_driver_absent')).toEqual([{ p_booking_id: 'b2' }]);
});

test('a trip goes to a trusted contact through WhatsApp, by the hand of the member', async ({ page }) => {
  await start(page);
  await page.goto(`${P}/bookings/b2`);
  await page.getByRole('button', { name: 'Share trip' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share your trip' });
  await sheet.getByRole('button', { name: 'Make a trip link' }).click();
  await expect(sheet.getByLabel('Your new link')).toBeVisible();
  const link = new URL(await sheet.getByRole('link', { name: 'Amma' }).getAttribute('href'));
  expect(link.origin + link.pathname).toBe('https://wa.me/919000000009');
  expect(link.searchParams.get('text')).toContain(`/trip#${TOKEN}`);
});

test('an administrator tests the delivery and reads the history', async ({ page }) => {
  const sent = await start(page, { data: adminSample(), size: { width: 1280, height: 900 } });
  await page.goto('/admin/ridemate?section=communication');
  await page.getByRole('button', { name: 'Send a test to me' }).click();
  await expect.poll(() => sent('send_ride_test_notice').length).toBe(1);
  await page.getByLabel('Result').selectOption('failed');
  await expect(page.getByText('The provider did not answer in time')).toBeVisible();
  await expect(page.getByText('In the mailbox', { exact: true })).toHaveCount(1); // the total stays, the delivered row is filtered out
});

test('the fee is paid in the app, the driver is paid by scanning a code, and the driver confirms it', async ({ page }) => {
  const data = sample();
  const payment = { amount_paise: 3200, share_paise: 15000, platform_fee_paise: 3000, transaction_fee_paise: 200, state: 'fee_kept', enabled: true, timing: 'direct', share_state: 'due' };
  data.rpc.get_ride_booking_payment = () => payment;
  data.rpc.mark_ride_share_sent = () => { payment.share_state = 'sent'; return { share_state: 'sent' }; };
  const sent = await start(page, { data });
  await page.goto(`${P}/bookings/b4`);
  await page.getByRole('button', { name: 'Show QR code' }).click();
  const code = page.getByRole('img', { name: 'UPI QR code for ₹150 to Dev Kumar' });
  await expect(code).toBeVisible();
  const box = await code.boundingBox();
  expect(box.x >= 0 && box.x + box.width <= phone.width).toBe(true);
  // What a phone reads from it: the account, the agreed amount and the booking.
  const pixels = await code.evaluate(async (svg) => {
    const copy = svg.cloneNode(true), size = 400;
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', size); copy.setAttribute('height', size);
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(copy.outerHTML)}`;
    await picture.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d');
    canvas.fillStyle = '#fff'; canvas.fillRect(0, 0, size, size); canvas.drawImage(picture, 0, 0, size, size);
    return { size, data: [...canvas.getImageData(0, 0, size, size).data] };
  });
  expect(jsQR(new Uint8ClampedArray(pixels.data), pixels.size, pixels.size)?.data).toBe('upi://pay?pa=dev.kumar%40okbank&pn=Dev%20Kumar&am=150.00&cu=INR&tn=RideMate%20RB-B4');
  await page.getByRole('button', { name: 'I have paid' }).click();
  await page.getByRole('button', { name: 'Yes, I have paid' }).click();
  await expect(page.getByText(/Please do not pay again/)).toBeVisible();
  await expect(code).toBeHidden();
  expect(sent('mark_ride_share_sent')).toEqual([{ p_booking_id: 'b4' }]);
});
