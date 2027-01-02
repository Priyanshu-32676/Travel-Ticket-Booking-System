import { test, expect } from '@playwright/test';
import { signIn, useBackend } from './support/ridemate';
import { travelAdmin, travelSample, withOffers } from './support/travel';

test('a customer sees the offers, applies a coupon to a quotation and takes it away again', async ({ page }) => {
  await useBackend(page, withOffers(travelSample()));
  await signIn(page);
  await page.goto('/customer/offers');
  await expect(page.getByRole('heading', { name: '₹100 off the service fee' })).toBeVisible();
  await expect(page.getByText('This coupon is for verified students')).toBeVisible();
  await page.goto('/customer/bookings/bk-1');
  const quote = page.locator('section', { has: page.getByRole('heading', { name: 'Your price', exact: true }) });
  await quote.getByLabel('Coupon code').fill('wrong1');
  await quote.getByRole('button', { name: 'Apply' }).click();
  await expect(quote.getByRole('alert')).toHaveText('This code does not exist');
  await quote.getByRole('button', { name: 'View 1 offer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use, save ₹100' }).click();
  await expect(quote.getByText('-₹100.00')).toBeVisible();
  await expect(quote.getByText('₹5,550.00')).toBeVisible();
  await quote.getByRole('button', { name: 'Remove coupon SAVE100' }).click();
  await expect(quote.getByText('₹5,650.00')).toBeVisible();
  await expect(quote.getByText('Coupon discount')).toHaveCount(0);
});

test('the website shows the running campaign and a note that stays closed', async ({ page }) => {
  await useBackend(page, withOffers(travelSample()));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'New Year. New Journeys.' })).toBeVisible();
  const note = page.getByText('Our office is closed on 26 January.');
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Close message' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'New Year. New Journeys.' })).toBeVisible();
  await expect(note).toHaveCount(0);
  await page.goto('/offers');
  await expect(page.getByRole('heading', { level: 1, name: 'Offers' })).toBeVisible();
});

test('an administrator makes a coupon, which stays off, and pauses another at once', async ({ page }) => {
  await useBackend(page, withOffers(travelAdmin()));
  await signIn(page);
  await page.goto('/admin/coupons');
  await page.getByRole('button', { name: 'New coupon' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Code').first().fill('summer20');
  await form.getByLabel('Name').fill('Summer');
  await form.getByLabel('Kind').selectOption('percent');
  await form.getByLabel('Percent', { exact: true }).fill('20');
  await form.getByLabel('Ends (Indian time)').fill('2030-05-01T10:00');
  const sent = page.waitForRequest(/rpc\/save_coupon/);
  await form.getByRole('button', { name: 'Save coupon' }).click();
  expect((await sent).postDataJSON().p).toMatchObject({ code: 'SUMMER20', kind: 'percent', percent: 20, value_paise: null, ends_at: '2030-05-01T10:00:00+05:30', funding: 'fee', budget_paise: null, is_active: false, services: ['Train', 'Flight'] });
  await expect(page.getByRole('button', { name: 'Turn on SUMMER20' })).toBeVisible();
  await page.getByRole('button', { name: 'Pause SAVE100' }).click();
  await expect(page.getByRole('button', { name: 'Turn on SAVE100' })).toBeVisible();
  for (const [path, name] of [['/admin/campaigns', 'Campaigns'], ['/admin/website', 'Website and app']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
});
