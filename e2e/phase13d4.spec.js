import { test, expect } from '@playwright/test';

const VIEWPORTS = [360, 390, 425, 768, 1024, 1366, 1440, 1920];
const ROUTES = ['/', '/services', '/contact', '/terms', '/privacy', '/refund-policy', '/login', '/register', '/forgot-password', '/verify-email'];

test.describe('Phase 13D.4 Responsive & Public/Auth E2E Verification', () => {
  for (const width of VIEWPORTS) {
    test(`renders without horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const route of ROUTES) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(overflow, `Horizontal overflow on ${route} at ${width}px`).toBe(false);
      }
    });
  }

  test('verifies homepage booking panel, Services, Contact, and Auth flows', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Har safar');
    await expect(page.getByText(/Tatkal/i)).toHaveCount(0);
    await page.getByRole('tab', { name: 'Train' }).click();
    await page.getByLabel(/^From/i).fill('Vijayawada');
    await page.getByLabel(/^To\b/i).fill('Hyderabad');
    await page.getByRole('option', { name: /Hyderabad Deccan/ }).click(); // the list of stations lies over the next fields until one is picked
    await page.getByRole('button', { name: /^Passengers/ }).click();
    await page.getByRole('button', { name: /Increase passengers/i }).click();

    await page.goto('/services');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Travel services for');

    await page.goto('/contact');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('How can we');

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Welcome back!/i })).toBeVisible();
    await expect(page.getByText(/Google/i)).toHaveCount(0);

    await page.goto('/verify-email');
    await expect(page.getByText('To verify your email, open the verification link from your registration email.')).toBeVisible();
  });
});
