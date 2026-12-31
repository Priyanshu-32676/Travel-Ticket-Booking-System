// Pictures for the Google Play listing, 1080 x 1920, from the finished website with sample data (no real customer).
// VITE_SUPABASE_URL=https://sample-project.supabase.co npm run build && npx vite preview --port 5181, then: node scripts/storeScreens.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

process.env.VITE_SUPABASE_URL ||= 'https://sample-project.supabase.co';
const { flagsOn, signIn, useBackend } = await import('../e2e/support/ridemate.js');
const { travelSample, withOffers } = await import('../e2e/support/travel.js');
const base = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5181';
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const hour = (h) => new Date(Date.now() + h * 3600000).toISOString();

const data = withOffers(travelSample(), { site: { announcement: '' } });
data.flags = flagsOn;
const [flight, other] = data.tables.bookings;
const paid = (n) => ({ quotations: [{ total_amount: n, currency: 'INR', status: 'accepted', valid_until: hour(-90), created_at: hour(-99) }], payments: [{ amount: n, status: 'verified', gateway_refund_state: null, payment_receipts: [{ id: 'r', receipt_number: 'x', generation_state: 'ready' }] }] });
data.tables.bookings = [flight, { ...other, id: 'bk-3', booking_reference: 'TRV-20270104-K2P9QX', source: 'Vijayawada', destination: 'Secunderabad', journey_date: day(4), passenger_count: 2, status: 'confirmed', created_at: hour(-80), tickets: [{ id: 't', ticket_number: '4526178390', uploaded_at: hour(-60) }], ...paid(2140) }];
data.rpc.get_my_ride_bookings = [];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await context.newPage();
await useBackend(page, data);
mkdirSync('android/store/screens', { recursive: true });
const shot = async (name) => { await page.waitForTimeout(1200); await page.screenshot({ path: `android/store/screens/${name}.png` }); };
await page.goto(`${base}/`); await shot('1-home');
await page.goto(`${base}/ridemate`); await shot('5-ridemate');
await signIn(page);
await page.goto(`${base}/customer`); await shot('2-dashboard');
await page.goto(`${base}/customer/bookings/new`);
await page.locator('#booking-source').fill('Vijayawada'); await page.locator('#booking-destination').fill('Hyderabad');
await page.keyboard.press('Escape'); await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); }); await shot('3-booking');
await page.goto(`${base}/customer/bookings`); await shot('4-my-trips');
await page.goto(`${base}/customer/bookings/bk-3`); await shot('6-trip');
await browser.close();
