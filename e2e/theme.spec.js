import { test, expect } from '@playwright/test';
import { flagsOn, signIn, useBackend } from './support/ridemate';
import { travelSample, withOffers } from './support/travel';

const surface = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.shell') ?? document.body).backgroundColor);
const LIGHT = 'rgb(247, 248, 250)', DARK = 'rgb(11, 19, 38)';
const open = async (page, path) => { const d = withOffers(travelSample()); d.flags = flagsOn; await useBackend(page, d); await signIn(page); await page.goto(path); };

test('the theme is chosen in the account and stays on every page and after loading again', async ({ page }) => {
  await open(page, '/customer/profile');
  expect(await surface(page)).toBe(LIGHT);
  const choice = page.getByRole('main').getByRole('radiogroup', { name: 'Theme' });
  await choice.getByRole('radio', { name: 'Dark' }).click();
  await expect(choice.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect.poll(() => surface(page)).toBe(DARK);
  for (const path of ['/customer', '/customer/ridemate', '/customer/bookings/bk-1']) { await page.goto(path); await expect(page.getByRole('main')).toBeVisible(); expect(await surface(page), path).toBe(DARK); }
  await page.goto('/customer/profile');
  await choice.getByRole('radio', { name: 'Light' }).click();
  await expect.poll(() => surface(page)).toBe(LIGHT);
});

test('without a choice it is the one of the device, also while the page is open, and it is there before the page is drawn', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => { new MutationObserver((_, o) => { if (document.body) { window.atBody = document.documentElement.classList.contains('dark'); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await useBackend(page, withOffers(travelSample()));
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await page.evaluate(() => window.atBody)).toBe(true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('what must be read at once stays readable in the dark: 112, the number plate, the amount of the running ride; paper is white', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yaarido_theme', 'dark'));
  await open(page, '/customer/ridemate/safety');
  const colours = (l) => l.evaluate((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor]; });
  expect(await colours(page.getByRole('link', { name: 'Call 112' }).first())).toEqual(['rgb(159, 18, 57)', 'rgb(255, 255, 255)']);
  await page.goto('/customer/ridemate/vehicles');
  expect(await colours(page.locator('.plate').first())).toEqual(['rgb(16, 29, 61)', 'rgb(255, 255, 255)']);
  await page.goto('/customer');
  expect((await colours(page.locator('.journey-card.is-live').getByText('₹272.00')))[0]).toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ media: 'print' });
  expect(await surface(page)).toBe(LIGHT);
});

test('the message of the office draws back after it was read, and comes again on request', async ({ page }) => {
  await page.clock.install();
  await useBackend(page, withOffers(travelSample()));
  await page.goto('/about');
  const note = page.getByText('Our office is closed on 26 January.');
  await expect(note).toBeVisible();
  await page.clock.runFor(10000);
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: 'Show the message' }).click();
  await expect(note).toBeVisible();
});

test('the sheet for the place, opened from the navy bar of the home page, has its own readable icons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/customer');
  await page.getByRole('button', { name: /Set your location/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Use current location' })).toBeVisible();
  const pale = await sheet.locator('svg').evaluateAll((all) => all.filter((e) => getComputedStyle(e).color === 'rgb(255, 255, 255)').length);
  expect(pale).toBe(0);
});
