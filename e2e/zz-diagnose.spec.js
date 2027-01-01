import { expect, test } from '@playwright/test';
import { flagsOn, signIn, useBackend } from './support/ridemate';
import { travelSample } from './support/travel';

for (const n of [1, 2, 3, 4, 5, 6]) {
  test(`diagnose ${n}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.addInitScript(() => {
      const note = (t) => { const a = JSON.parse(sessionStorage.getItem('zz') || '[]'); a.push(`${location.pathname} ${t} ${Math.round(performance.now())}`); sessionStorage.setItem('zz', JSON.stringify(a.slice(-14))); };
      note('start');
      for (const e of ['beforeunload', 'pagehide', 'load', 'vite:preloadError']) window.addEventListener(e, () => note(e), true);
    });
    await useBackend(page, { ...travelSample(), flags: flagsOn });
    await signIn(page);
    const bad = [];
    for (let i = 0; i < 8; i += 1) {
      await page.evaluate(() => { try { sessionStorage.removeItem('yatrasetu_reloaded_at'); } catch { /* first page */ } }).catch(() => {});
      await page.goto('/customer/bookings'); await page.goto('/customer/bookings/new'); await page.reload();
      for (const [go, to] of [['goBack', '/customer/bookings'], ['goForward', '/customer/bookings/new']]) {
        await page[go]();
        await page.waitForTimeout(700);
        const at = new URL(page.url()).pathname;
        if (at !== to) bad.push(`${i} ${go}: ${at} | ${await page.evaluate(() => `${sessionStorage.getItem('yatrasetu_reloaded_at')} ${sessionStorage.getItem('zz')}`)}`);
      }
    }
    console.log(`DIAG ${n} bad=${bad.length}\n${bad.join('\n')}`);
    expect(true).toBe(true);
  });
}
