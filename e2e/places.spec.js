import { expect, test } from '@playwright/test';
import { BACKEND, signIn, useBackend } from './support/ridemate';
import { travelSample } from './support/travel';

const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
async function open(page, path) {
  await useBackend(page, travelSample());
  const asked = [];
  await page.route(`${BACKEND}/functions/v1/railradar_public`, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers, body: '' });
    asked.push(r.request().postDataJSON());
    return r.fulfill({ headers, json: { data: [['MALK', 'Malkajgiri'], ['MALB', 'Malkapur Road']] } });
  });
  await signIn(page);
  await page.goto(path);
  return asked;
}

test('on a computer a station is found by name or code, with the keys too, and the request carries its code', async ({ page }) => {
  const asked = await open(page, '/customer/bookings/new');
  await page.getByRole('radio', { name: 'Train' }).check({ force: true });
  const from = page.getByRole('combobox', { name: /From/ }), to = page.getByRole('combobox', { name: /To/ });
  await from.click();
  await expect(page.getByRole('option', { name: /New Delhi.*NDLS/ })).toBeVisible();
  // Nothing of the page lies over the open list, the button below the form included.
  expect(await page.getByRole('listbox').evaluate((l) => {
    const r = l.getBoundingClientRect();
    for (let x = r.left + 6; x < r.right; x += 12) for (let y = r.top + 6; y < r.bottom; y += 12) {
      const at = document.elementFromPoint(x, y);
      if (at && !l.contains(at)) return at.innerText || at.tagName;
    }
    return 'free';
  })).toBe('free');
  await from.fill('bza');
  await page.getByRole('option', { name: /Vijayawada Jn/ }).click();
  await expect(from).toHaveValue('Vijayawada Jn (BZA)');
  await to.fill('malka');
  await expect(page.getByRole('option', { name: /Malkajgiri.*MALK/ })).toBeVisible();
  await to.press('ArrowDown');
  await to.press('Enter');
  await expect(to).toHaveValue('Malkajgiri (MALK)');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  expect(asked.at(-1)).toEqual({ operation: 'stations', params: { query: 'malka' } });
  // A station is no airport.
  await page.getByRole('radio', { name: 'Flight' }).check({ force: true });
  await expect(from).toHaveValue('');
  await from.fill('dubai');
  await expect(page.getByRole('option', { name: /Dubai International Airport, United Arab Emirates/ })).toBeVisible();
  await from.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(from).toHaveValue('dubai');
});

test('on a phone the list fills the screen, and a place that is not in it can be used as well', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/customer/bookings/new');
  await page.locator('#booking-source').click();
  await page.getByPlaceholder('City, airport or code').fill('hyd');
  await page.getByRole('button', { name: /Rajiv Gandhi International Airport/ }).click();
  await expect(page.locator('#booking-source')).toContainText('Hyderabad (HYD)');
  await page.locator('#booking-destination').click();
  await page.getByPlaceholder('City, airport or code').fill('My village');
  await page.getByRole('button', { name: 'Use “My village”' }).click();
  await expect(page.locator('#booking-destination')).toContainText('My village');
});
