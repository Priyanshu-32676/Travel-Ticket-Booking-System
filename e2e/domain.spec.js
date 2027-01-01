import { expect, test } from '@playwright/test';
import { adminSample, flagsOn, signIn, useBackend } from './support/ridemate';
import { travelAdmin, travelSample, withOffers } from './support/travel';

// Nobody may be led to the first address of the website (now only a redirect), to a developer's computer or to a foreign site.
const OPEN = ['/', '/services', '/bus', '/offers', '/about', '/contact', '/live-train-status', '/verify-receipt', '/terms', '/privacy', '/refund-and-cancellation', '/delete-account', '/login', '/register', '/forgot-password', '/ridemate', '/ridemate/policies'];
const MINE = ['', '/bookings', '/bookings/new', '/bookings/bk-1', '/payments', '/tickets', '/live-train-status', '/history', '/refunds', '/offers', '/notifications', '/profile',
  '/ridemate', '/ridemate/find', '/ridemate/offer', '/ridemate/rides', '/ridemate/drive', '/ridemate/messages', '/ridemate/payments', '/ridemate/account', '/ridemate/bookings/b1'].map((p) => `/customer${p}`);
const OFFICE = ['', '/bookings', '/bookings/bk-1', '/customers', '/quotations', '/payments', '/refunds', '/tickets', '/settings', '/coupons', '/campaigns', '/website', '/security', '/reports', '/history', '/feedback', '/account-deletions', '/ridemate'].map((p) => `/admin${p}`);
// Opened on purpose, in a new tab or by the phone: WhatsApp, maps and the credit line on them, the social pages of the office and the railway's own site.
const ELSEWHERE = /^(wa\.me|api\.whatsapp\.com|(www\.)?(google\.com|openstreetmap\.org|instagram\.com|facebook\.com|x\.com|youtube\.com|linkedin\.com|ola\.maps|olamaps\.io|olakrutrim\.com|leafletjs\.com)|maps\.olakrutrim\.com|maps\.google\.com|([\w-]+\.)*(gov\.in|nic\.in|irctc\.co\.in)|play\.google\.com)$/;

for (const [who, paths, data] of [['visitor', OPEN], ['customer', MINE, travelSample], ['office', OFFICE, () => withOffers(travelAdmin())]]) {
  test(`every page for the ${who} stays on our own address`, async ({ page, baseURL }) => {
    test.setTimeout(120000);
    const home = new URL(baseURL).host;
    const faults = new Set();
    page.on('request', (r) => { if (/netlify\.app/.test(r.url())) faults.add(`request ${r.url()}`); });
    page.on('framenavigated', (f) => { if (f === page.mainFrame() && !f.url().startsWith('about:') && new URL(f.url()).host !== home) faults.add(`left for ${f.url()}`); });
    if (data) {
      const answers = { ...data(), flags: flagsOn };
      if (who === 'office') answers.functions = adminSample().functions;
      await useBackend(page, answers);
      await signIn(page);
    } else await useBackend(page);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 });
      const there = new URL(page.url()).pathname;
      if (data && !there.startsWith(path.split('/').slice(0, 2).join('/'))) faults.add(`${path} led to ${there}`);
      for (const link of await page.evaluate(() => [...document.querySelectorAll('a[href], form[action], link[rel=canonical], meta[property^=og][content^=http]')].map((e) => e.href || e.getAttribute('action') || e.content))) {
        const url = new URL(link, page.url());
        if (!/^https?:$/.test(url.protocol) || [home, 'yaarido.in'].includes(url.host)) continue;
        if (!ELSEWHERE.test(url.host)) faults.add(`${path} links to ${url.host}`);
      }
    }
    expect([...faults]).toEqual([]);
    // Reloading, going back and going forward keep the page and the sign-in. Each page is on the screen before the next step, as for a person:
    // Safari's engine drops a step in the history that is asked for while the page before is still starting.
    const at = async (path) => { await expect(page).toHaveURL(new RegExp(`${path}$`)); await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 }); };
    await page.goto(paths[1]); await at(paths[1]); await page.goto(paths[2]); await at(paths[2]);
    await page.reload(); await at(paths[2]);
    await page.goBack(); await at(paths[1]);
    await page.goForward(); await at(paths[2]);
  });
}
