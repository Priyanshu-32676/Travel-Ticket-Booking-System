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
  await panel.getByRole('button', { name: 'Find a ride' }).last().click();
  await expect(panel.getByRole('alert')).toContainText('select both pickup and destination');
  await panel.getByRole('button', { name: 'Offer a ride' }).click();
  await expect(panel.getByRole('button', { name: 'Continue' })).toBeVisible();

  // Tickets: Enter and the button both go on.
  await panel.getByRole('tab', { name: 'Train' }).click();
  await panel.getByRole('button', { name: 'Continue' }).click();
  await expect(panel.getByRole('alert').first()).toHaveText('Where do you start?');
  await expect(panel.getByRole('alert').last()).toHaveText('Where do you want to go?');
  await panel.getByLabel(/^From/).fill('Vijayawada');
  await panel.getByLabel(/^To\b/).fill('Delhi');
  await panel.getByLabel(/^To\b/).press('Enter');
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

test('a page file that is missing after an update loads the page again, but never holds back who is leaving', async ({ page }) => {
  const missing = (leaving) => page.evaluate((go) => {
    window.same = true;
    if (go) window.dispatchEvent(new Event('beforeunload'));
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
  }, leaving);
  await page.goto('/about');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await missing(true);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.same)).toBe(true);
  await page.goto('/contact');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await missing(false).catch(() => {});
  await expect.poll(() => page.evaluate(() => window.same === undefined).catch(() => false)).toBe(true);
});

test('the bottom menu makes room for the badge of the host only while the badge is drawn', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?from=app');
  const menu = page.getByRole('navigation', { name: 'Main places' });
  await expect(menu).toBeVisible();
  const plain = (await menu.boundingBox()).height;
  await page.evaluate(() => { const f = document.createElement('iframe'); f.id = 'nl-badge-frame'; f.title = 'badge'; f.style.cssText = 'position:fixed;bottom:0;right:0;width:216px;height:92px;clip-path:path("M 0 0 Z")'; document.body.append(f); });
  expect((await menu.boundingBox()).height).toBe(plain);
  await page.evaluate(() => { document.getElementById('nl-badge-frame').style.clipPath = 'path("M 10 10 H 200 V 80 H 10 Z")'; });
  expect((await menu.boundingBox()).height).toBeGreaterThan(plain + 40);
});
