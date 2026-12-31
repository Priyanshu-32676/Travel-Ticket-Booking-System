import { test, expect } from '@playwright/test';

for (const width of [360, 1366]) {
  test('receipt verification layout and record-only result at ' + width, async ({page}) => {
    await page.setViewportSize({width,height:800});
    await page.route('**/functions/v1/verify_receipt',route => route.fulfill({status:200,
      contentType:'application/json',headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({state:'issued',signature_valid:true,receipt_number:'YST-RCP-20270105-000001',
        issuer:'YatraSetu Travels',document_type:'payment',amount_paise:11000,currency:'INR',
        issued_at:'2027-01-05T10:00:00Z',integrity:'not_checked'})}));
    await page.goto('/verify-receipt?token=' + 'a'.repeat(64));
    await expect(page.getByText('Authentic registered receipt')).toBeVisible();
    await expect(page.getByText(/registered record was verified/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  });
}
