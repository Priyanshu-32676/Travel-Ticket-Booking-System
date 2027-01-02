import { test, expect } from '@playwright/test';
import { signIn, useBackend } from './support/ridemate';
import { travelSample, withOffers } from './support/travel';

// On a phone a place is chosen from a list, on a computer it is typed.
async function place(page, id, name) {
  const field = page.locator(id);
  if (await field.evaluate((e) => e.tagName === 'INPUT')) { await field.fill(name); return field.press('Tab'); } // leaving the field closes its list
  await field.click();
  await page.getByPlaceholder(/ or code$/).fill(name);
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^(Use “)?${name}`) }).first().click();
  return expect(field).toContainText(name);
}

test('the dashboard shows what waits and My trips filters by service, group and words', async ({ page }) => {
  await useBackend(page, withOffers(travelSample()));
  await signIn(page);
  await page.goto('/customer');
  await page.getByRole('region', { name: 'Your journeys' }).getByRole('link', { name: /Your price is ready.*₹5,650.00/ }).click();
  await expect(page).toHaveURL(/bookings\/bk-1$/);
  await page.goto('/customer/bookings');
  const card = page.getByRole('article', { name: 'Flight, Hyderabad to Delhi' });
  await expect(card.getByText(/Price valid: \d+ h/)).toBeVisible();
  await expect(card.locator('[inert]')).toHaveCount(1); // closed: out of reach for the keyboard and a screen reader
  await card.getByRole('button', { expanded: false }).click(); // a tap opens the rest
  await expect(card.getByText('TRV-20270112-F1A2B3')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Get help with TRV-20270112-F1A2B3' })).toBeVisible();
  await page.getByRole('group', { name: 'Kind of trip' }).getByRole('button', { name: 'Booked rides' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('article', { name: /pooling/ }).first()).toBeVisible();
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /Cancelled/ }).click();
  await expect(page).toHaveURL(/service=RideMate&show=cancelled/);
  await expect(page.getByRole('article').getByText(/Cancelled/).first()).toBeVisible();
  await page.goto('/customer/bookings');
  await page.getByRole('button', { name: 'Search your trips' }).click();
  await page.getByLabel(/Search by reference/).fill('nowhere at all');
  await expect(page.getByRole('heading', { name: 'No trip matches' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all trips' }).click();
  await expect(card).toBeVisible();
});

test('a phone has the four places at the bottom and a way back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await useBackend(page, withOffers(travelSample()));
  await signIn(page);
  await page.goto('/customer');
  const bar = page.getByRole('navigation', { name: 'Main places' });
  await expect(bar.getByRole('link')).toHaveText(['Home', /^(\d+ new)?Trips$/, /^(\d+ new)?RideMate$/, 'Account']);
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0);
  await bar.getByRole('link', { name: /Trips$/ }).click();
  await expect(bar.getByRole('link', { name: /Trips$/ })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'View quotation' }).first().click();
  await expect(page.getByRole('button', { name: 'See the price' })).toBeInViewport();
  await page.getByRole('button', { name: 'See the price' }).click();
  await expect(page.getByRole('heading', { name: 'Your price', exact: true })).toBeInViewport();
  await page.getByRole('link', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/customer\/bookings$/);
});

test('the booking form swaps places, counts people, fills in a saved passenger and keeps one only when asked', async ({ page }) => {
  const kept = [];
  await useBackend(page, withOffers(travelSample()));
  await page.route('**/rest/v1/saved_passengers**', (route) => { if (route.request().method() !== 'POST') return route.fallback(); kept.push(...route.request().postDataJSON()); return route.fulfill({ status: 201, body: '' }); });
  await signIn(page);
  await page.goto('/customer/bookings/new?travelType=Train');
  await place(page, '#booking-source', 'Agra');
  await place(page, '#booking-destination', 'agra');
  await page.locator('#journey-date').click();
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('From and to are the same place.')).toBeVisible();
  await place(page, '#booking-destination', 'Pune');
  await page.getByRole('button', { name: 'Swap from and to' }).click();
  await expect(page.locator('#booking-source')).toHaveValue('Pune');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to passengers' }).click();
  await page.getByRole('button', { name: 'Add passenger' }).click();
  await expect(page.getByText('Passenger 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sample Friend, 32' }).click();
  await expect(page.getByLabel(/Full name/).first()).toHaveValue('Sample Friend');
  await expect(page.getByRole('button', { name: 'Sample Friend, 32' })).toBeDisabled();
  await page.getByLabel(/Full name/).nth(1).fill('Second Person');
  await page.getByLabel(/Age/).nth(1).fill('40');
  await page.getByLabel(/Gender/).nth(1).selectOption({ index: 1 });
  await expect(page.getByRole('checkbox', { name: /Keep these passengers/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /Keep these passengers/ }).check();
  await page.getByRole('button', { name: 'Review request' }).click();
  await expect(page.getByText('You pay nothing now.')).toBeVisible();
  await page.getByRole('button', { name: 'Send booking request' }).click();
  await expect(page.getByRole('heading', { name: 'Booking request received' })).toBeVisible();
  await expect.poll(() => kept.map((k) => k.full_name)).toEqual(['Second Person']);
  await page.goto('/customer/bookings/new');
  await page.getByRole('button', { name: 'Pune to Agra' }).click();
  await expect(page.locator('#booking-destination')).toHaveValue('Agra');
  await page.goto('/customer/profile/edit#passengers');
  await expect(page.getByRole('button', { name: 'Remove Sample Friend' })).toBeVisible();
});

test.describe('with a finger', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chrome lets a test send real touch events');
  test.use({ hasTouch: true, viewport: { width: 390, height: 800 } });
  const pull = async (page, far) => {
    const client = await page.context().newCDPSession(page);
    const at = (type, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
    await at('touchStart', 300);
    for (let y = 320; y <= 300 + far; y += 20) await at('touchMove', y);
    await at('touchEnd');
  };
  test('a pull from the top loads the trips again, a short one does not, and a form is never lost', async ({ page }) => {
    await useBackend(page, withOffers(travelSample()));
    await signIn(page);
    let asked = 0;
    await page.route('**/rest/v1/bookings**', (route) => { asked += 1; return route.fallback(); });
    await page.goto('/customer/bookings');
    await expect(page.getByRole('article').first()).toBeVisible();
    const first = asked;
    await pull(page, 60);
    await page.waitForTimeout(300);
    expect(asked).toBe(first);
    await pull(page, 260);
    await expect.poll(() => asked).toBeGreaterThan(first);
    await expect(page.getByRole('article').first()).toBeVisible();
    await page.goto('/customer/bookings/new?travelType=Train');
    await place(page, '#booking-source', 'Agra');
    await pull(page, 260);
    await page.waitForTimeout(300);
    await expect(page.locator('#booking-source')).toContainText('Agra');
  });
});

test('installed as an app: the four places are on the public pages too, and who is signed in starts on their own page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await useBackend(page, withOffers(travelSample()));
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Main places' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(bar).toBeHidden(); // on the website
  await page.goto('/?from=app');
  await expect(bar.getByRole('link')).toHaveText(['Home', /^(\d+ new)?Trips$/, /^(\d+ new)?RideMate$/, 'Account']);
  await bar.getByRole('link', { name: /Trips$/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page);
  await page.goto('/?from=app');
  await expect(page).toHaveURL(/\/customer$/);
});
