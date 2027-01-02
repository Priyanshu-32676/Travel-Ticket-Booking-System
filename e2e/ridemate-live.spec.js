import { test, expect } from '@playwright/test';
import { ROAD, flagsOn, sample, signIn, track, useBackend } from './support/ridemate';

const TRIP = '/customer/ridemate/trip';
const webgl = (page) => page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
async function start(page, { edit, size = { width: 390, height: 844 } } = {}) {
  await page.setViewportSize(size);
  const data = sample();
  data.flags = flagsOn;
  edit?.(data);
  const calls = await useBackend(page, data);
  await signIn(page);
  return { data, calls, sent: (name) => calls.filter((c) => c.name === name).map((c) => c.body) };
}
// The same ride seen by its driver, with a second passenger who still waits.
const asDriver = (data) => {
  const [b] = data.rpc.get_my_ride_bookings({ p_booking_id: 'b1' });
  const first = { ...b, role: 'driver', other: { ...b.other, name: 'Priya' } };
  const all = [first, { ...first, id: 'b9', status: 'CONFIRMED', other: { ...b.other, name: 'Rahul' } }];
  data.rpc.get_my_ride_bookings = (a) => (a.p_booking_id ? all.filter((x) => x.id === a.p_booking_id) : all);
  data.rpc.get_ride_track = () => track({ steps: [{ at: 9000, text: 'Turn right onto the bridge', turn: 'turn-right' }] });
  data.rpc.share_ride_position = (a) => ({ accepted: true, seq: a.p_fix.seq, route_version: 1 });
};

test('the passenger sees every new position without reloading, and a new road when the driver leaves the old one', async ({ page }) => {
  const { calls } = await start(page);
  await page.goto(`${TRIP}/b1`);
  const sheet = page.getByRole('region', { name: 'Trip' });
  await expect(sheet.getByText(/^Live · /)).toBeVisible();
  const left = sheet.getByText(/km ·/);
  const before = await left.innerText();
  await page.waitForTimeout(500);
  for (const step of [14, 16]) { calls.tell('ride_live_locations', track({ step, seq: 50 + step, age: 0 }).position); await page.waitForTimeout(1000); }
  await expect(left).not.toHaveText(before);
  // Three places far from the road: the page says so and shows no arrival time of the old road.
  const at = track({ step: 16, age: 0 }).position;
  for (const i of [1, 2, 3, 4]) { calls.tell('ride_live_locations', { ...at, lat: at.lat + 0.002 * i, lon: at.lon + 0.005 + 0.001 * i, seq: 80 + i, updated_at: new Date().toISOString(), recorded_at: new Date().toISOString() }); await page.waitForTimeout(1500); }
  await expect(page.getByRole('alert').getByText(/The driver took another road/)).toBeVisible();
  await expect(left).toBeHidden();
  const line = [[at.lat + 0.008, at.lon + 0.009], ROAD[24], ...ROAD.slice(25)];
  calls.tell('ride_live_routes', track({ line, version: 2 }).route);
  await expect(page.getByText(/The driver took another road/)).toBeHidden();
  await expect(left).toBeVisible();
  // An answer that was late on its way changes nothing.
  const now = await left.innerText();
  calls.tell('ride_live_locations', track({ step: 2, seq: 41, age: 60 }).position);
  await page.waitForTimeout(800);
  expect(await left.innerText()).toBe(now);
});

test('the big map starts in this browser, and the simple one takes over when it cannot be loaded', async ({ page }) => {
  await start(page);
  await page.goto(`${TRIP}/b1`);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 20000 });
  const big = await webgl(page);
  console.log(`${test.info().project.name}: ${big ? 'the big map' : 'no WebGL here, the simple map'}`);
  if (big) {
    await expect(page.getByRole('img', { name: 'Vehicle' })).toBeVisible();
    await page.getByRole('button', { name: 'Show the whole route' }).click();
    await expect(page.getByRole('button', { name: 'Recentre' })).toBeVisible();
  }
  await page.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await page.reload();
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/^Live · /)).toBeVisible();
});

test('an old position is never called live, and the trip page offers 112 and the chat', async ({ page }) => {
  await start(page, { edit: (d) => { d.rpc.get_ride_track = () => track({ age: 400 }); } });
  await page.goto(`${TRIP}/b1`);
  await expect(page.getByText(/^Not live · last seen/)).toBeVisible();
  await expect(page.getByText(/^Live ·/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Emergency: call 112' }).first()).toHaveAttribute('href', 'tel:112');
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.getByRole('link', { name: /Chat/ }).click();
  await expect(page).toHaveURL(/messages\?with=b1/);
});

test('the driver shares from the phone, sees the next turn and both passengers, and sharing goes on on other pages', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'The position of the browser can be set in Chromium only');
  await context.grantPermissions(['geolocation']);
  const spot = (i) => context.setGeolocation({ latitude: ROAD[12][0] + ((ROAD[13][0] - ROAD[12][0]) * i) / 30, longitude: ROAD[12][1] + ((ROAD[13][1] - ROAD[12][1]) * i) / 30, accuracy: 8 });
  await spot(0);
  const { sent } = await start(page, { edit: asDriver });
  await page.goto(`${TRIP}/b1`);
  await expect(page.getByText('Turn right onto the bridge')).toBeVisible();
  await expect(page.getByRole('button', { name: /Rahul/ })).toBeVisible();
  await page.getByRole('button', { name: 'Share my location' }).click();
  await expect.poll(() => sent('share_ride_position').length).toBeGreaterThan(0);
  const fix = sent('share_ride_position')[0].p_fix;
  expect(Object.keys(fix)).toEqual(expect.arrayContaining(['lat', 'lon', 'accuracy', 'speed', 'heading', 'age_ms', 'seq']));
  await page.getByRole('link', { name: 'Back to the booking' }).click();
  await expect(page.getByText('You are sharing your position')).toBeVisible();
  const n = sent('share_ride_position').length;
  for (let i = 1; i < 7; i += 1) { await spot(i); await page.waitForTimeout(1000); }
  expect(sent('share_ride_position').length).toBeGreaterThan(n);
  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await expect.poll(() => sent('stop_ride_location').length).toBe(1);
  await expect(page.getByText('You are sharing your position')).toBeHidden();
});

for (const size of [{ width: 320, height: 568 }, { width: 430, height: 932 }, { width: 844, height: 390 }, { width: 820, height: 1180 }]) {
  test(`the live trip fits ${size.width} x ${size.height}`, async ({ page }) => {
    await start(page, { size, edit: asDriver });
    await page.goto(`${TRIP}/b1`);
    await expect(page.getByText(/^Live · /)).toBeVisible();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const box = async (l) => l.boundingBox();
    const over = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
    const sheet = await box(page.getByRole('region', { name: 'Trip' })), sos = await box(page.getByRole('link', { name: 'Emergency: call 112' }).first());
    expect(over(sheet, sos)).toBe(false);
    if (await webgl(page)) {
      for (const b of await page.locator('.live-controls .live-control').all()) { const c = await box(b); if (!c) continue; expect(over(c, sheet)).toBe(false); expect(over(c, sos)).toBe(false); expect(c.width).toBeGreaterThanOrEqual(44); }
    }
    const done = page.getByRole('button', { name: 'Complete ride' });
    await done.scrollIntoViewIfNeeded();
    const d = await box(done);
    expect(d.y + d.height).toBeLessThanOrEqual(size.height + 1);
  });
}

test('the whole route stands in the middle of the free part of the map, not behind or far from the panel', async ({ page }) => {
  await start(page, { size: { width: 844, height: 390 } });
  await page.goto(`${TRIP}/b1`);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 20000 });
  test.skip(!(await webgl(page)), 'the big map needs WebGL');
  await expect(page.getByRole('img', { name: 'Vehicle' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Show the whole route' }).click();
  await page.waitForTimeout(1200);
  // The vehicle stands in the middle already before the click, so measure when the camera has arrived.
  const car = page.getByRole('img', { name: 'Vehicle' });
  await expect(async () => { const a = await car.boundingBox(); await page.waitForTimeout(400); expect(await car.boundingBox()).toEqual(a); }).toPass({ timeout: 10000, intervals: [1200] });
  const sheet = await page.getByRole('region', { name: 'Trip' }).boundingBox(), at = await car.boundingBox();
  expect(Math.abs(at.x + at.width / 2 - (sheet.x + sheet.width + 844) / 2)).toBeLessThan(70);
});
