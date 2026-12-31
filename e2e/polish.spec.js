import { test, expect } from '@playwright/test';
import { signIn, useBackend } from './support/ridemate';
import { flightBooking, payment, travelSample } from './support/travel';

const FINISHED = ['/', '/services', '/bus', '/about', '/contact', '/ridemate'];
const PLAIN = ['/offers', '/ridemate/policies', '/live-train-status', '/terms', '/privacy', '/refund-and-cancellation'];
// The program has taken over the page the build finished.
const alive = (page) => page.waitForFunction(() => { const h = document.querySelector('main h1, main h2'); return h && Object.keys(h).some((k) => k.startsWith('__reactFiber')); });

test('public pages arrive finished, each with its own title, description, address and preview', async ({ request }) => {
  const seen = new Set();
  for (const path of [...FINISHED, ...PLAIN]) {
    const html = await (await request.get(path)).text();
    const title = /<title>([^<]+)/.exec(html)[1];
    const description = /name="description" content="([^"]+)/.exec(html)[1];
    expect(seen.has(title) || seen.has(description), path).toBe(false);
    seen.add(title); seen.add(description);
    expect(description.length, path).toBeLessThanOrEqual(160);
    expect(/rel="canonical" href="https:\/\/[^/]+([^"]*)"/.exec(html)[1], path).toBe(path);
    expect(html).toContain('property="og:image"');
    expect((html.match(/<h1/g) ?? []).length, path).toBe(FINISHED.includes(path) ? 1 : 0);
  }
  expect((await request.get('/og.jpg')).headers()['content-type']).toContain('image/jpeg');
});

test('the sitemap lists public pages only, and private pages ask not to be indexed', async ({ page, request }) => {
  const map = await (await request.get('/sitemap.xml')).text();
  for (const path of [...FINISHED, ...PLAIN]) expect(map).toContain(`${path}</loc>`);
  expect(map).not.toMatch(/\/(customer|admin|login|register|trip|verify-receipt)/);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://');
  await useBackend(page, travelSample());
  await signIn(page);
  await page.goto('/customer/bookings');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
});

test('a finished page comes alive without an error and without moving', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { window.moved = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.moved += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
  await useBackend(page, travelSample());
  for (const path of FINISHED) {
    await page.goto(path);
    await alive(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    expect(await page.evaluate(() => window.moved), path).toBeLessThan(0.1);
  }
  expect(errors).toEqual([]);
});

test('payment success shows only for a payment the server has confirmed', async ({ page }) => {
  await useBackend(page, travelSample({ booking: flightBooking({ status: 'payment_submitted' }), payments: [payment({ status: 'submitted', verified_at: null })] }));
  await signIn(page);
  await page.goto('/customer/bookings/bk-1/payment-success');
  await expect(page.getByRole('heading', { name: 'Payment confirmation unavailable' })).toBeVisible();
  await expect(page.getByText('Payment Successful')).toHaveCount(0);
  await expect(page.locator('.success-tick')).toHaveCount(0);
});

test('a confirmed payment shows its mark, amount and receipt', async ({ page }) => {
  await useBackend(page, travelSample({ booking: flightBooking({ status: 'confirmed' }), payments: [payment()] }));
  await signIn(page);
  await page.goto('/customer/bookings/bk-1/payment-success');
  await expect(page.getByRole('heading', { name: 'Payment Successful' })).toBeVisible();
  await expect(page.locator('.success-tick')).toBeVisible();
  await expect(page.getByText('YS-2027-0001')).toBeVisible();
});

for (const motion of ['reduce', 'no-preference']) {
  test(`motion setting "${motion}" is respected`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await useBackend(page, travelSample());
    await page.goto('/bus');
    await alive(page);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    if (motion === 'reduce') expect(running).toBe(0); else expect(running).toBeGreaterThan(0);
  });
}

for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
  test(`public pages fit at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await useBackend(page, travelSample());
    for (const path of [...FINISHED, '/login', '/register', '/no-such-page']) {
      await page.goto(path);
      await alive(page);
      await expect(page.getByRole('heading').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
}
