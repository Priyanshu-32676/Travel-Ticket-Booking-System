import { expect, test } from '@playwright/test';
import { BACKEND, ME, flagsOn, signIn, useBackend } from './support/ridemate';
import { travelAdmin, travelSample } from './support/travel';

// The way in and the way out: website, login, own first page, logout, website.
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function answers(email) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: ME, exp })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ME, aud: 'authenticated', role: 'authenticated', email, user_metadata: {}, app_metadata: {} } };
}
async function door(page, data, { wrong = false } = {}) {
  data.flags = flagsOn;
  await useBackend(page, data);
  const asked = [];
  await page.route(`${BACKEND}/auth/v1/token**`, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers, body: '' });
    asked.push(r.request().postDataJSON());
    return wrong ? r.fulfill({ status: 400, headers, json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }) : r.fulfill({ headers, json: answers(asked.at(-1).email) });
  });
  return asked;
}
async function logIn(page, email) {
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a-long-password-1');
  await page.getByRole('button', { name: 'Log In' }).click();
}

test('a visitor sees the website, logs in, works and is on the website again after the logout', async ({ page }) => {
  const asked = await door(page, travelSample());
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Har safar, yaari ke saath/);
  await expect(page.getByRole('link', { name: 'Create a free account' })).toBeVisible();
  await page.locator('header').getByRole('link', { name: 'Login' }).click();
  await logIn(page, 'traveller@example.com');
  await expect(page).toHaveURL(/\/customer$/);
  expect(asked).toHaveLength(1);

  // The website knows who is there and leads back to the account.
  await page.goto('/');
  await expect(page.locator('header').getByRole('link', { name: 'My account' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create a free account' })).toHaveCount(0);

  await page.goto('/customer/profile');
  await page.getByRole('button', { name: 'Log out' }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('header').getByRole('link', { name: 'Login' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)))).toEqual([]);

  // Nothing of the account opens any more, and a link to it asks for the login.
  await page.getByRole('link', { name: 'Find a bike ride' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/customer/payments');
  await expect(page).toHaveURL(/\/login/);
});

test('an administrator lands in the administration, a traveller never does', async ({ page }) => {
  await door(page, travelAdmin());
  await page.goto('/login');
  await logIn(page, 'admin@example.com');
  await expect(page).toHaveURL(/\/admin/);

  const other = await page.context().browser().newContext();
  const guest = await other.newPage();
  const data = travelSample(); data.flags = flagsOn;
  await useBackend(guest, data); await signIn(guest);
  await guest.goto('/admin/customers');
  await expect(guest).toHaveURL(/\/$/);
  await other.close();
});

test('a wrong password says so and keeps the visitor on the page', async ({ page }) => {
  await door(page, travelSample(), { wrong: true });
  await page.goto('/login');
  await logIn(page, 'traveller@example.com');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('the registration checks the form and then sends it once', async ({ page }) => {
  await door(page, travelSample());
  const sent = [];
  await page.route(`${BACKEND}/auth/v1/signup**`, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ headers, body: '' });
    sent.push(r.request().postDataJSON());
    return r.fulfill({ headers, json: { ...answers('new@example.com').user, confirmation_sent_at: new Date().toISOString(), identities: [{}] } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Create a free account' }).click();
  await expect(page).toHaveURL(/\/register/);
  await page.getByRole('button', { name: 'Create Account' }).click();
  expect(sent).toHaveLength(0);
  await page.getByLabel('Full Name').fill('Asha Rao');
  await page.getByLabel('Email Address').fill('new@example.com');
  await page.getByPlaceholder('9876543210').fill('9876543210');
  await page.getByLabel('Password', { exact: true }).fill('a-long-password-1');
  await page.getByLabel('Confirm Password', { exact: true }).fill('a-long-password-1');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create Account' }).click();
  await expect(page).toHaveURL(/\/(verify-email|login)/);
  expect(sent).toHaveLength(1);
});

test('the home page tells its two ways step by step and opens the questions', async ({ page }) => {
  await page.goto('/');
  const how = page.locator('#how-it-works');
  await how.getByRole('button', { name: /Meet and ride/ }).click();
  await expect(how.locator('.hm-app')).toContainText('Say your start code');
  await how.getByRole('button', { name: 'Get a ticket' }).click();
  await expect(how.getByRole('button', { name: /Receive your price/ })).toBeVisible();
  await expect(how.getByRole('link', { name: 'Request a ticket' })).toHaveAttribute('href', '/customer/bookings/new');
  await page.getByRole('button', { name: 'To the office' }).click();
  await expect(page.getByRole('heading', { name: 'Offer it once, drive it all week' })).toBeVisible();
  await page.getByRole('button', { name: 'When do I need to pay?' }).click();
  await expect(page.getByText(/You only pay after our team reviews/)).toBeVisible();
});
