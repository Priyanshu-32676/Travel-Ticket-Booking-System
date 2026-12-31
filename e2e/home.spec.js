import { expect, test } from '@playwright/test';
import { useBackend } from './support/ridemate';

test('the home page puts shared rides first and keeps the tickets', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Har safar, yaari ke saath/);
  const panel = page.locator('#booking-panel');
  await expect(panel.getByRole('tab').first()).toHaveText('Rides');

  // The form is fetched with the first tap. It asks for both places before it goes on.
  await panel.getByRole('button', { name: 'Where from?' }).click();
  await expect(panel.getByPlaceholder('Where from?')).toBeVisible();
  await panel.getByRole('button', { name: 'Search rides' }).click();
  await expect(panel.getByRole('alert')).toContainText('select both pickup and destination');
  await panel.getByRole('button', { name: 'Offer a ride' }).click();
  await expect(panel.getByRole('button', { name: 'Continue' })).toBeVisible();

  // Tickets: the fields stand outside their form element, so Enter and the button both have to work.
  await panel.getByRole('tab', { name: 'Train' }).click();
  await panel.getByRole('button', { name: 'Start Booking' }).click();
  await expect(panel.getByRole('alert')).toContainText('enter both origin and destination');
  await panel.getByLabel('From').fill('Vijayawada');
  await panel.getByLabel('To', { exact: true }).fill('Delhi');
  await panel.getByLabel('To', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/login/);

  await page.goto('/');
  await panel.getByRole('tab', { name: 'Bus' }).click();
  await expect(panel).toContainText('Bus booking is coming soon');
});

test('terms, privacy and refund show a draft and say so', async ({ page }) => {
  await useBackend(page);
  for (const [path, words] of [['/terms', 'We are not Indian Railways or IRCTC'], ['/privacy', 'We show no advertising'], ['/refund-policy', 'You get back everything you paid for it']]) {
    await page.goto(path);
    await expect(page.getByRole('note')).toContainText('Draft, waiting for review');
    await expect(page.locator('#policy-content')).toContainText(words);
  }
});
