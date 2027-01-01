import { test, expect } from '@playwright/test';
import { adminSample, flagsOn, sample, signIn, useBackend } from './support/ridemate';

// What an automatic rule check (ridemate-screens.spec.js) cannot see: the keyboard alone, the size of what a thumb has to hit, a slow line.
// It is not a test with a real screen reader. That is in docs/ridemate/DEVICE_CHECKLIST.md.
const P = '/customer/ridemate';
const PAGES = [P, `${P}/drive`, `${P}/find`, `${P}/offer`, `${P}/rides/ride-1`, `${P}/bookings/b1`, `${P}/messages?with=b1`, `${P}/notifications?settings=1`, `${P}/verification`, `${P}/safety`, '/admin/ridemate?section=overview', '/admin/ridemate?section=settings'];
async function open(page, data) {
  const answers = data(); answers.flags = flagsOn;
  await useBackend(page, answers); await signIn(page);
}
const ready = async (page) => {
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('main [aria-label="Loading"]')).toHaveCount(0);
};

for (const [who, data] of [['member', sample], ['admin', adminSample]]) {
  const pages = PAGES.filter((p) => p.startsWith('/admin') === (who === 'admin'));
  test(`${who}: everything is reached with the Tab key, in sight and with a visible frame`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, data);
    const faults = [];
    for (const url of pages) {
      await page.goto(url); await ready(page);
      const count = await page.evaluate(() => [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.tabIndex >= 0).length);
      const reached = new Set();
      for (let i = 0; i < count + 5; i += 1) {
        await page.keyboard.press('Tab');
        const at = await page.evaluate(async () => {
          const e = document.activeElement; if (!e || e === document.body) return null;
          // Safari scrolls to the focus with the next picture, not at once.
          const inSight = () => { const b = e.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
          for (let i = 0; i < 20 && !inSight(); i += 1) await new Promise((go) => { requestAnimationFrame(go); });
          window.stops ??= []; if (!window.stops.includes(e)) window.stops.push(e);
          const css = (x) => { const s = getComputedStyle(x); return `${s.outlineStyle}|${s.outlineWidth}|${s.boxShadow}|${s.borderColor}|${s.backgroundColor}`; };
          const now = css(e), parent = e.parentElement && css(e.parentElement);
          const s = getComputedStyle(e); const framed = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) || (s.boxShadow !== 'none' && /[1-9]px/.test(s.boxShadow)) || (e.closest('label, [class*="focus-within"]') && parent !== now);
          return { n: window.stops.indexOf(e), name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 50), framed: Boolean(framed), seen: inSight() };
        });
        if (!at) continue;
        if (!reached.has(at.n) && !at.framed) faults.push(`${url}: no frame on "${at.name}"`);
        if (!reached.has(at.n) && !at.seen) faults.push(`${url}: "${at.name}" has the focus out of sight`);
        reached.add(at.n);
      }
      if (reached.size < count * 0.9) faults.push(`${url}: Tab reaches ${reached.size} of ${count}`); // radio buttons of one group count as one stop
    }
    expect(faults).toEqual([]);
  });
  test(`${who}: buttons are big enough for a thumb`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, data);
    const faults = [];
    for (const url of pages) {
      await page.goto(url); await ready(page);
      faults.push(...await page.evaluate((u) => [...document.querySelectorAll('button, a[href], input[type=checkbox], input[type=radio], select')].filter((e) => {
        if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sr-only, .maplibregl-control-container, .leaflet-control-container')) return false;
        const box = (e.closest('label') ?? e).getBoundingClientRect();
        const inText = e.tagName === 'A' && getComputedStyle(e).display === 'inline'; // a link inside a sentence
        return !inText && box.width > 1 && (box.height < 32 || box.width < 32);
      }).map((e) => { const b = (e.closest('label') ?? e).getBoundingClientRect(); return `${u}: ${Math.round(b.width)}x${Math.round(b.height)} "${(e.getAttribute('aria-label') || e.textContent || e.name).trim().slice(0, 40)}"`; }), url));
    }
    expect(faults).toEqual([]);
  });
}

test('a dialog keeps the keyboard inside, closes with Escape and gives the focus back', async ({ page }) => {
  await open(page, sample);
  await page.goto(`${P}/bookings/b1`); await ready(page);
  const opener = page.getByRole('button', { name: 'Share trip' });
  await opener.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => { const e = document.activeElement; return e === document.body || Boolean(e.closest('dialog, [role=dialog]')); })).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('on a slow line the page says that it loads, then shows the rides, and asks for each thing once', async ({ page }) => {
  await open(page, sample);
  const asked = [];
  await page.route(/\/rest\/v1\/rpc\//, async (route) => { asked.push(`${new URL(route.request().url()).pathname.split('/').pop()} ${route.request().postData()}`); await new Promise((r) => { setTimeout(r, 1500); }); await route.fallback(); });
  await page.goto(`${P}/rides`);
  await expect(page.locator('main [aria-label="Loading"], main [role=status]').first()).toBeVisible();
  await ready(page);
  // The development server (CI) runs every effect twice on purpose (React StrictMode). The built website must ask once.
  const times = await page.locator('script[src="/@vite/client"]').count() ? 2 : 1;
  const often = Object.entries(Object.groupBy(asked, (x) => x)).filter(([, x]) => x.length > times).map(([k, x]) => `${k} ${x.length}`);
  expect(often).toEqual([]);
});

test('who wants less movement on the screen gets it', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await page.goto('/ridemate'); await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50).length)).toBe(0);
});
