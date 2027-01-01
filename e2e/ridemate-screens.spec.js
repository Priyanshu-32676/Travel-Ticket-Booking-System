import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { TOKEN, adminSample, flagsOn, sample, signIn, useBackend } from './support/ridemate';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'); // put in from outside: the security policy blocks foreign scripts
const P = '/customer/ridemate';
const MEMBER = ['/ridemate', '/ridemate/policies', '/ridemate/policies/terms', '/ridemate/policies/fraud-assistance', `/trip#${TOKEN}`, P, `${P}/drive`, `${P}/verification`, `${P}/vehicles`, `${P}/vehicles/new`, `${P}/offer`, `${P}/find`, `${P}/request`, `${P}/rides`, `${P}/rides?tab=offered`, `${P}/rides/c1`, `${P}/bookings/b1`, `${P}/bookings/d1`,
  `${P}/trip/b1`, `${P}/trip/d2`, `${P}/messages`, `${P}/messages?with=b1`, `${P}/notifications`, `${P}/notifications?settings=1`, `${P}/safety`, `${P}/account`, `${P}/payments`, `${P}/payments?as=driver`];
const ADMIN = ['overview', 'health', 'communication', 'corrected', 'driver', 'photos', 'papers', 'insurance', 'check-members', 'check-vehicles', 'conflicts', 'flagged', 'expired', 'documents', 'reports', 'appeals', 'claims', 'legal', 'members', 'drivers', 'vehicles', 'communities', 'reviews', 'active', 'rides', 'requests', 'bookings', 'payments', 'maps', 'states', 'settings', 'audit'].map((s) => `/admin/ridemate?section=${s}`)
  .concat('/admin/ridemate?section=check-documents&member=x&document=doc-10', '/admin/security');

async function visit(page, url) {
  await page.goto(url);
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Loading...')).toHaveCount(0);
  // The live map has started, or the simple one took over. Leaving while it loads is reported as a fault by Firefox and Safari.
  if (/\/trip\/[bd]/.test(url)) await expect(page.locator('main [aria-busy="false"], main .leaflet-container').first()).toBeAttached({ timeout: 20000 });
  await expect(page.locator('main [aria-label="Loading"], dialog [aria-label="Loading"]')).toHaveCount(0);
}

for (const [who, screens, data] of [['member', MEMBER, sample], ['admin', ADMIN, adminSample]]) {
  for (const width of [320, 360, 375, 390, 414, 430, 768, 844, 1024, 1440]) {
    test(`every ${who} screen fits ${width}px, without errors or accessibility faults`, async ({ page }) => {
      test.setTimeout(120000);
      const faults = [];
      page.on('pageerror', (e) => faults.push(`${page.url()} ${e.message}`));
      // 2152398850 is Firefox's code for a font it stopped loading because the test went on to the next page. Any other font fault still counts.
      page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|download failed.*status=2152398850/s.test(m.text())) faults.push(`${page.url()} ${m.text().slice(0, 200)}`); });
      await page.setViewportSize({ width, height: width === 844 ? 390 : width < 768 ? 780 : 900 });
      const answers = data();
      answers.flags = flagsOn;
      await useBackend(page, answers);
      await signIn(page);
      for (const url of screens) {
        await visit(page, url);
        const wide = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth + 1;
          const scrolls = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(n).overflowX)) return true; return false; };
          return [...document.querySelectorAll('main *, header *, nav *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > limit && !scrolls(e); }).slice(0, 3).map((e) => `${e.tagName} ${e.textContent.slice(0, 40)}`);
        });
        if (wide.length) faults.push(`${url} is wider than ${width}px: ${wide.join(' | ')}`);
        if ([390, 1440].includes(width)) {
          // Colours are judged when the entrance is over, not while a card is still half transparent.
          await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => Promise.race([a.finished.catch(() => {}), new Promise((r) => { setTimeout(r, 2000); })]))));
          await page.evaluate(AXE);
          const found = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }));
          for (const v of found.violations) faults.push(`${url} ${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160)).join(' || ')}`);
        }
      }
      expect(faults).toEqual([]);
    });
  }
}
