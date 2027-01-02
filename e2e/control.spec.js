import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { flagsOn, sample, signIn, useBackend } from './support/ridemate';
import { travelAdmin } from './support/travel';

test('the dashboard shows what waits, the numbers of a period, and finds every page', async ({ page }) => {
  const calls = await useBackend(page, travelAdmin());
  await signIn(page);
  await page.goto('/admin');
  await expect(page.getByRole('link', { name: /Fuel shares to send/ })).toHaveAttribute('href', '/admin/ridemate?section=payments&show=payout_due');
  await expect(page.getByText('Left for Yaarido, estimate').locator('xpath=following-sibling::dd')).toHaveText('₹8,017');
  await expect(page.getByRole('row', { name: /^RideMate/ })).toContainText('₹1,617');
  await page.getByRole('button', { name: '7 days' }).click();
  await expect.poll(() => { const c = calls.filter((x) => x.name === 'get_control_numbers').at(-1).body; return (Date.parse(c.p_to) - Date.parse(c.p_from)) / 86400000; }).toBe(6);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(await readFile(await file.path(), 'utf8')).toContain('"Train","46","31"');
  if (await page.getByRole('button', { name: 'Open admin menu' }).isVisible()) await page.getByRole('button', { name: 'Open admin menu' }).click();
  const menu = page.getByRole('navigation', { name: 'Admin navigation' });
  await menu.getByRole('searchbox', { name: 'Find a page' }).fill('payout');
  await expect(menu.getByRole('link')).toHaveText(['Settlements']);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settlements');
});

test('settlements: search, a coupon that the driver does not pay for, and a transfer that came back', async ({ page }) => {
  const data = travelAdmin();
  data.rpc.return_ride_payout = { state: 'payout_due' };
  const calls = await useBackend(page, data);
  await signIn(page);
  await page.goto('/admin/ridemate?section=payments&show=all');
  const first = page.getByRole('article').filter({ hasText: 'RB-1042' });
  await expect(first).toContainText('Coupon, paid by Yaarido− ₹20');
  await expect(first).toContainText('Fuel share for the driver₹225');
  await page.getByRole('searchbox', { name: 'Search' }).fill('412345678901');
  await page.getByRole('button', { name: 'Search settlements' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Typed by hand; no bank has confirmed it to the website.');
  await page.getByRole('button', { name: 'The transfer came back' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Wrong UPI ID');
  await page.getByRole('dialog').getByRole('button', { name: 'The money came back' }).click();
  await expect.poll(() => calls.find((c) => c.name === 'return_ride_payout')?.body).toEqual({ p_payment_id: 'st4', p_reason: 'Wrong UPI ID' });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain('"RB-1044"');
  expect(text).not.toContain('9000000003');
});

test('a driver sees fuel shares by week and month, and says which road they take', async ({ page }) => {
  const data = { ...sample(), flags: flagsOn, otherRoads: true };
  await useBackend(page, data);
  await signIn(page);
  await page.goto('/customer/ridemate/drive');
  await expect(page.getByText('Your cost coming back. It is not income.')).toBeVisible();
  await page.getByRole('tab', { name: 'Monthly' }).click();
  await expect(page.getByRole('table', { name: 'Fuel share of completed rides' }).getByRole('row')).toHaveCount(5);
  await page.goto('/customer/ridemate/offer');
  for (const [name, text] of [['Pickup location', 'KL Univ'], ['Destination location', 'Vijayawada']]) {
    await page.getByRole('combobox', { name }).fill(text);
    await page.getByRole('option').first().click();
  }
  const roads = page.getByRole('group', { name: 'Which road will you take?' }).getByRole('radio');
  await expect(roads).toHaveCount(2);
  await expect(roads.first()).toBeChecked(); // the road of the map service, not the shortest or the longest
  const sofar = page.getByRole('complementary', { name: 'Your ride so far' });
  await expect(sofar.getByText('14.2 km', { exact: true }).last()).toBeVisible();
  await roads.nth(1).check();
  await expect(sofar.getByText('16.9 km', { exact: true }).last()).toBeVisible();
  await page.reload();
  await expect(roads.nth(1)).toBeChecked();
});
