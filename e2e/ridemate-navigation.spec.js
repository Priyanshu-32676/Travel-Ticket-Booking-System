import { test, expect } from '@playwright/test';

for (const width of [390, 1366]) {
  test(`RideMate round trip at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/');
    if (width < 1024) await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    const entry = page.locator('header').getByRole('link', { name: 'RideMate', exact: true });
    await entry.click();
    await expect(page).toHaveURL(/\/ridemate$/);
    await expect(page.getByRole('heading', {level: 1})).toContainText('Share the Journey. Share the Cost.');
    await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.getByRole('link', { name: 'Back to Yaarido' }).click();
    await expect(page).toHaveURL(/\/$/);
    // As in domain.spec.js: Safari's engine loses a step that comes while the page is still starting.
    await page.waitForFunction(() => { const h = document.querySelector('main h1'); return h && !/Share the Journey/.test(h.textContent) && Object.keys(h).some((k) => k.startsWith('__reactFiber')); });
    await page.getByRole('link', {name: 'More about RideMate'}).click();
    await expect(page).toHaveURL(/\/ridemate$/);
    await page.goto('/customer/ridemate/offer');
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/admin/ridemate');
    await expect(page).toHaveURL(/\/login$/);
  });
}
