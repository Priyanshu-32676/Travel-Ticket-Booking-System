import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { signIn, useBackend } from './support/ridemate';
import { flightBooking, travelAdmin, travelSample } from './support/travel';

test('the bus page says coming soon, takes a reminder, and never opens the form', async ({ page }) => {
  const calls = await useBackend(page, travelSample());
  await signIn(page);
  await page.goto('/bus');
  await expect(page.getByRole('main').getByText('Coming Soon')).toBeVisible();
  await page.getByRole('button', { name: 'Notify me' }).click();
  await expect(page.getByRole('button', { name: 'You are on the list' })).toHaveAttribute('aria-pressed', 'true');
  expect(calls.filter((c) => c.name === 'bus_waitlist').at(-1).body).toEqual({ p_on: true });
  await page.goto('/customer/bookings/new');
  await expect(page.getByRole('radiogroup', { name: 'Travel type' }).getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('radio', { name: 'Bus' })).toHaveCount(0);
});

test('the dashboard offers train, flight, bus, bike pooling and car pooling', async ({ page }) => {
  await useBackend(page, travelSample());
  await signIn(page);
  await page.goto('/customer');
  const tiles = page.getByRole('list', { name: 'Services' });
  for (const name of ['Train', 'Flight', 'Bus', 'Bike pooling', 'Carpooling']) await expect(tiles.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(tiles.getByText('coming soon')).toHaveCount(1);
  await tiles.getByRole('link', { name: /Bike pooling/ }).click();
  await expect(page).toHaveURL(/\/customer\/ridemate\/find/);
  await page.goto('/customer');
  await tiles.getByRole('link', { name: /^Bus/ }).click();
  await expect(page).toHaveURL(/\/bus$/);
});

test('a flight request carries cabin, time, stops and baggage', async ({ page }) => {
  const calls = await useBackend(page, travelSample());
  await signIn(page);
  await page.goto('/customer');
  await page.getByRole('list', { name: 'Services' }).getByRole('link', { name: /^Flight/ }).click();
  await page.locator('#booking-source').fill('Hyderabad');
  await page.locator('#booking-destination').fill('Delhi');
  await page.getByRole('option', { name: /Indira Gandhi/ }).click();
  await page.locator('#journey-date').click();
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('group', { name: /Cabin class/i }).getByRole('radio', { name: /^Business/ }).check({ force: true });
  await page.getByLabel(/Stops/i).selectOption('nonstop');
  await page.getByRole('button', { name: /Continue|Next/i }).click();
  await page.getByLabel(/Full name/i).first().fill('Sample Traveller');
  await page.getByLabel(/Age/i).first().fill('24');
  await page.getByLabel(/Gender/i).first().selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Review request' }).click();
  await expect(page.getByText('Non-stop only')).toBeVisible();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Send booking request' }).click();
  await expect.poll(() => calls.find((c) => c.name === 'create_booking')?.body.p_flight).toMatchObject({ cabin: 'business', stops: 'nonstop', baggage: 'checked' });
});

test('the customer sees the flight, its airport times and the price before accepting', async ({ page }) => {
  await useBackend(page, travelSample());
  await signIn(page);
  await page.goto('/customer/bookings/bk-1');
  await expect(page.getByText('IndiGo 6E 204')).toBeVisible();
  await expect(page.getByText(/^\d+ \w+ \d{4}, 06:05$/)).toBeVisible();
  await expect(page.getByText(/5,650/).first()).toBeVisible();
});

test('staff withdraw a quotation when the fare changed, or give more time', async ({ page }) => {
  const calls = await useBackend(page, travelAdmin());
  await signIn(page);
  await page.goto('/admin/bookings/bk-1');
  await page.getByRole('button', { name: 'Give more time' }).click();
  await page.getByLabel('New end').fill(new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16));
  await page.getByRole('button', { name: 'Give more time' }).last().click();
  await expect.poll(() => calls.some((c) => c.name === 'extend_quotation')).toBe(true);
  await page.getByRole('button', { name: 'Fare changed' }).click();
  await page.getByLabel('Reason for the customer').fill('The airline raised the fare');
  await page.getByRole('button', { name: 'Withdraw quotation' }).click();
  await expect.poll(() => calls.find((c) => c.name === 'revise_quotation')?.body).toEqual({ p_quotation_id: 'q-1', p_reason: 'The airline raised the fare' });
});

test('a Super Admin opens bus booking after a clear question', async ({ page }) => {
  const calls = await useBackend(page, travelAdmin());
  await signIn(page);
  await page.goto('/admin/settings');
  await page.getByRole('switch', { name: 'Bus booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open bus booking' }).click();
  await expect.poll(() => calls.find((c) => c.name === 'set_bus_bookings')?.body.p_on).toBe(true);
});

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'); // put in from outside: the security policy blocks foreign scripts
const PUBLIC = ['/', '/services', '/bus', '/about', '/contact', '/live-train-status', '/terms', '/no-such-page'];
const SIGNED_OUT = ['/login', '/register', '/forgot-password'];
const MEMBER = ['/customer', '/customer/bookings/new', '/customer/bookings', '/customer/bookings/bk-1', '/customer/tickets', '/customer/payments', '/customer/refunds', '/customer/history', '/customer/notifications', '/customer/profile', '/customer/profile/edit', '/customer/offers', '/customer/live-train-status'];
const ADMIN = ['/admin', '/admin/bookings', '/admin/bookings/bk-1', '/admin/quotations', '/admin/payments', '/admin/tickets', '/admin/settings'];

for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1440]) {
  test(`every travel screen fits ${width}px without errors, with less motion as well`, async ({ page }) => {
    test.setTimeout(120000);
    const faults = [];
    page.on('pageerror', (e) => faults.push(`${page.url()} ${e.message}`));
    // 2152398850 is Firefox's code for a font it stopped loading because the test went on to the next page. Any other font fault still counts.
    page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|download failed.*status=2152398850/s.test(m.text())) faults.push(`${page.url()} ${m.text().slice(0, 200)}`); });
    await page.setViewportSize({ width, height: width < 768 ? 780 : 900 });
    await page.emulateMedia({ reducedMotion: width % 20 ? 'no-preference' : 'reduce' });
    const visit = async (urls) => {
      for (const url of urls) {
        await page.goto(url);
        await expect(page.getByRole('heading').first(), url).toBeVisible({ timeout: 15000 });
        await page.waitForTimeout(60);
        const wide = await page.evaluate(() => {
          const extra = document.documentElement.scrollWidth - innerWidth;
          return extra <= 0 ? '' : `${extra}px: ${[...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map((e) => `${e.tagName}.${e.className}`.slice(0, 80)).join(' | ')}`;
        });
        if (wide) faults.push(`${url} is too wide by ${wide}`);
        if ([390, 1440].includes(width) && !url.startsWith('/admin')) {
          // Colours are judged when the entrance is over, not while a card is still half transparent.
          await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity).map((a) => Promise.race([a.finished.catch(() => {}), new Promise((r) => { setTimeout(r, 2000); })]))));
          await page.evaluate(AXE);
          const found = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }));
          for (const v of found.violations) faults.push(`${url} ${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160)).join(' || ')}`);
        }
      }
    };
    await useBackend(page, travelSample());
    await visit([...PUBLIC, ...SIGNED_OUT]);
    await signIn(page);
    await visit(MEMBER);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await useBackend(page, travelAdmin({ booking: flightBooking({ status: 'under_review' }), quotes: [] }));
    await visit(ADMIN);
    expect(faults).toEqual([]);
  });
}
