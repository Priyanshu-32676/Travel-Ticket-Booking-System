import { test, expect } from '@playwright/test';
import { signIn, useBackend } from './support/ridemate';
import { travelAdmin, travelSample, withOffers } from './support/travel';

test('deleting an account: the page is open to everybody, a customer asks and takes it back', async ({ page }) => {
  const calls = await useBackend(page, withOffers(travelSample()));
  await page.goto('/delete-account');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Delete your .+ account$/);
  await expect(page.getByRole('heading', { name: 'What we have to keep' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toBeVisible();
  await signIn(page);
  await page.goto('/customer/profile');
  await page.getByRole('link', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/profile\/edit#delete$/);
  await page.getByLabel(/Why do you want to leave/).fill('I travel less now');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('A trip is still ahead')).toBeVisible();
  expect(calls.find((c) => c.name === 'request_account_deletion').body).toEqual({ p_reason: 'I travel less now' });
  await page.getByRole('button', { name: 'Take the request back' }).click();
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeVisible();
});

test('the administration does not delete an account while something is open', async ({ page }) => {
  await useBackend(page, withOffers(travelAdmin()));
  await signIn(page);
  await page.goto('/admin/account-deletions');
  const buttons = page.getByRole('button', { name: 'Delete account' });
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(1)).toBeDisabled();
  await buttons.nth(0).click();
  await expect(page.getByRole('dialog')).toContainText('This cannot be undone');
});

test('the installed app has its manifest and the link to the Android app', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  expect(Array.isArray(await (await request.get('/.well-known/assetlinks.json')).json())).toBe(true);
});
