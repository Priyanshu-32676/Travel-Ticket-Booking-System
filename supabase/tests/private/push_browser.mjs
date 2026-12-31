// The service worker of the website in a real Chromium: a notice arrives while no page of ours is in front, twice the same, one without content, and a tap.
// Not tested here: the way from Google, Mozilla or Apple to a real phone. That needs real devices (docs/ridemate/DEVICE_CHECKLIST.md).
//   SITE=<a built website on this computer> node supabase/tests/private/push_browser.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const SITE = process.env.SITE || 'http://localhost:5188';
const ok = (m) => console.log(`PASS: ${m}`);
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--headless=new'] });
const context = await browser.newContext({ permissions: ['notifications'] });
const page = await context.newPage();
await page.goto(`${SITE}/ridemate`);
await page.evaluate(() => navigator.serviceWorker.ready);
const cdp = await context.newCDPSession(page);
const found = new Promise((done) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { const r = registrations.find((x) => x.scopeURL.startsWith(SITE)); if (r) done(r.registrationId); }));
await cdp.send('ServiceWorker.enable');
const registrationId = await found;
const push = (data) => cdp.send('ServiceWorker.deliverPushMessage', { origin: SITE, registrationId, data });
const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, link: n.data?.link })));
const until = async (n) => { for (let i = 0; i < 50; i += 1) { if ((await shown()).length === n) return shown(); await page.waitForTimeout(100); } throw new Error(`expected ${n} notices, got ${JSON.stringify(await shown())}`); };

const note = { title: 'The driver has arrived', body: 'Please go to the pickup point.', tag: 'booking-1', link: '/customer/ridemate/notifications' };
await push(JSON.stringify(note));
assert.deepEqual(await until(1), [note]);
await push(JSON.stringify({ ...note, body: 'Second time' }));
await page.waitForTimeout(500);
assert.deepEqual((await until(1))[0].body, 'Second time');
ok('a notice is shown with its text and link; a second one about the same matter replaces it');
await push('this is not JSON');
assert.ok((await until(2)).some((n) => n.title === 'YatraSetu RideMate' && n.body === 'Open RideMate to read your notice.'));
ok('a broken message shows a plain notice and breaks nothing');

// A tap: the event as the browser sends it, in the worker itself.
const worker = context.serviceWorkers().find((w) => w.url().startsWith(SITE));
const tap = (link) => worker.evaluate(async (to) => {
  const went = [], wait = [];
  const e = new Event('notificationclick');
  e.notification = { close: () => went.push('closed'), data: to === null ? undefined : { link: to } };
  e.waitUntil = (p) => wait.push(p);
  const all = self.clients.matchAll, open = self.clients.openWindow;
  self.clients.matchAll = async () => []; self.clients.openWindow = async (u) => { went.push(u); };
  self.dispatchEvent(e); await Promise.all(wait);
  self.clients.matchAll = all; self.clients.openWindow = open;
  return went;
}, link);
assert.deepEqual(await tap('/customer/ridemate/bookings/1'), ['closed', `${SITE}/customer/ridemate/bookings/1`]);
assert.deepEqual(await tap(null), ['closed', `${SITE}/customer/ridemate/notifications`]);
for (const bad of ['https://evil.example/login', '//evil.example', 'javascript:alert(1)']) assert.deepEqual(await tap(bad), ['closed']);
ok('a tap opens the right page of our own website and never another one');

await context.setOffline(true);
await page.goto(`${SITE}/ridemate/find`).catch(() => {});
assert.match(await page.locator('body').innerText(), /offline|no connection|internet/i);
ok('without network the offline page appears');
await browser.close();
