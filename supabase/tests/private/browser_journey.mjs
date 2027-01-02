// Member and reviewer work through the real pages, against real sign-in, functions, database and storage on this computer.
//   VITE_SUPABASE_URL=http://127.0.0.1:54331 VITE_SUPABASE_ANON_KEY=... VITE_RIDEMATE_ENABLED=true npx vite build --outDir <dir>
//   npx vite preview --outDir <dir> --port 5188 &  node supabase/tests/private/browser_journey.mjs
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { PASSWORD, cleanup, day, person, specimens, sql, tick } from './world.mjs';

const SITE = process.env.SITE || 'http://localhost:5188';
const shots = process.env.SHOTS;
const ok = (m) => console.log(`PASS: ${m}`);
sql('UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true');
const [asha, reviewer] = await Promise.all([person('Asha Testperson'), person('Page Reviewer', 'reviewer')]);
const docs = await specimens();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const faults = [];
async function signedIn(who, options) {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => faults.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_|posthog|fonts/i.test(m.text())) faults.push(m.text()); });
  await page.goto(`${SITE}/login`);
  await page.getByLabel(/e-?mail/i).first().fill(who.email);
  await page.getByLabel(/^password/i).first().fill(PASSWORD);
  await page.getByRole('button', { name: /^(log ?in|sign ?in)/i }).last().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  return page;
}
const snap = (page, name) => (shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : null);
const phone = await signedIn(asha, { ...devices['Pixel 7'] });
ok('the member signs in with e-mail and password');

await phone.goto(`${SITE}/customer/ridemate/join`);
await phone.getByLabel(/^Full name/).fill('Asha Testperson');
await phone.getByLabel(/^Display name/).fill('Asha');
await phone.getByLabel(/^Date of birth/).fill('2001-03-03');
await phone.getByLabel('City').fill('Vijayawada');
await phone.getByLabel('State').selectOption('Andhra Pradesh');
await phone.getByRole('button', { name: 'College student' }).click();
await phone.getByLabel('College', { exact: true }).fill('Test College');
await phone.getByLabel('Roll number').fill('T-100');
await phone.getByLabel('Course').fill('B.Tech CSE');
await phone.getByLabel('Year of study').selectOption('2');
await phone.getByLabel('You finish in').selectOption({ index: 3 });
for (const box of await phone.getByRole('checkbox').all()) await box.check();
await snap(phone, 'p-join');
await phone.getByRole('button', { name: /^Join RideMate/ }).click();
await phone.waitForURL(/verification/);
ok('the join form saves everything and leads to verification');

async function send(name, file, fill = async () => {}) {
  await phone.getByRole('button', { name: new RegExp(`^(Add|Send again|Replace): ${name}`) }).click();
  const sheet = phone.getByRole('dialog');
  await sheet.locator('input[type=file]').first().setInputFiles({ name: file.name, mimeType: file.type, buffer: Buffer.from(file.bytes) });
  await fill(sheet);
  await snap(phone, `p-send-${name.replace(/\W+/g, '-').toLowerCase()}`);
  await sheet.getByRole('button', { name: 'Send for checking' }).click();
  await sheet.waitFor({ state: 'hidden' });
}
await send('Photo of you', await docs.photo('Face of a test person'));
await send('Identity and age proof', await docs.photo('Voter ID', 'Asha Testperson'), (s) => s.getByLabel('Which ID?').selectOption('voter_id'));
await send('College ID', await docs.photo('College ID', 'T-100'), async (s) => { const d = s.locator('input[type=date]'); if (await d.count()) await d.fill(day(300)); });
await send('Driving licence', await docs.photo('Driving licence'), async (s) => { await s.getByLabel('Licence number').fill('AP3920110099999'); await s.getByRole('checkbox', { name: /MCWOG/ }).check(); await s.locator('input[type=date]').fill(day(500)); });
await phone.getByRole('button', { name: 'Read', exact: true }).click();
await tick(phone.getByRole('dialog'));
await phone.getByRole('button', { name: 'I accept these rules' }).click();
await phone.getByText('You accepted them.').waitFor();
await phone.waitForTimeout(300);
await snap(phone, 'p-verification');
assert.equal(sql(`SELECT count(*) FROM public.ride_documents WHERE owner_id = '${asha.id}' AND status = 'pending'`), '4');
assert.equal(sql(`SELECT count(*) FROM storage.objects WHERE bucket_id = 'ridemate-docs' AND name LIKE '${asha.id}/%'`), '4');
ok('photo, ID, college ID and licence are sent from a phone and stored');

await phone.goto(`${SITE}/customer/ridemate/vehicles/new`);
await phone.getByRole('button', { name: /motorcycle|bike/i }).first().click();
if (await phone.getByRole('button', { name: /^Continue/ }).count()) await phone.getByRole('button', { name: /^Continue/ }).click();
await phone.getByLabel('Company').fill('Honda'); await phone.getByLabel('Model').fill('Shine'); await phone.getByLabel('Colour').fill('Black');
await phone.getByLabel('Year made').fill('2021');
await phone.getByLabel(/^Mileage/).fill('45');
const plate = `AP39UI${String(Math.floor(Math.random() * 9000) + 1000)}`;
await phone.getByLabel('Number plate').fill(plate);
await snap(phone, 'p-vehicle');
await tick(phone.getByRole('group', { name: 'Please confirm' }));
await phone.getByRole('button', { name: 'Save and continue' }).click();
for (const side of ['Front', 'Rear', 'Side']) await send(`${side} photo`, await docs.photo(`${side} of vehicle`, plate));
for (const [name, until] of [['Registration', 2000], ['Insurance', 200], ['Pollution', 100]]) await send(name, await docs.scan(name, plate), (s) => s.locator('input[type=date]').fill(day(until)));
await phone.goto(`${SITE}/customer/ridemate/vehicles`);
await phone.getByText('Not verified yet').waitFor();
await snap(phone, 'p-vehicles');
assert.equal(sql(`SELECT count(*) FROM public.ride_documents d JOIN public.ride_vehicles v ON v.id = d.vehicle_id WHERE v.registration_number = '${plate}' AND d.status = 'pending'`), '6');
ok('a vehicle is added with three photos and three papers');

const desk = await signedIn(reviewer, { viewport: { width: 1440, height: 900 } });
await desk.goto(`${SITE}/admin/ridemate`);
await desk.getByRole('heading', { name: 'Needs you now' }).waitFor();
await desk.getByRole('link', { name: /IDs and photos/ }).waitFor();
await snap(desk, 'd-overview');
await desk.goto(`${SITE}/admin/ridemate?section=identity`);
const row = desk.getByRole('row', { name: /Identity & Age Proof/i }).filter({ hasText: 'Asha' }).last();
await row.waitFor(); await snap(desk, 'd-queue');
await row.getByRole('button', { name: 'Check' }).click();
const sheet = desk.getByRole('dialog').first();
await sheet.getByRole('img', { name: /sent by the member/ }).waitFor();
assert.ok(await sheet.getByRole('img', { name: /sent by the member/ }).evaluate((i) => i.complete || new Promise((r) => { i.onload = () => r(true); })));
await snap(desk, 'd-member');
ok('the reviewer finds the ID in the queue and sees the picture through a short private link');
const answer = async (button, reason) => {
  const box = desk.getByRole('dialog').last();
  if (reason) await box.getByLabel(/Reason|How did you/).fill(reason);
  await box.getByRole('button', { name: button }).click();
};
await sheet.getByRole('button', { name: 'Send back' }).first().click();
await answer('Send back', 'The name is not readable');
await desk.getByText('The member is told').waitFor();
await phone.goto(`${SITE}/customer/ridemate/notifications`);
await phone.getByText(/The name is not readable/).first().waitFor();
await snap(phone, 'p-alerts');
await phone.goto(`${SITE}/customer/ridemate/verification`);
await phone.getByText(/The name is not readable/).first().waitFor();
await send('Identity and age proof', await docs.photo('Voter ID, sharper', 'Asha Testperson'), (s) => s.getByLabel('Which ID?').selectOption('voter_id'));
ok('a document sent back shows its reason, and a corrected copy can be sent');

await desk.goto(`${SITE}/admin/ridemate?section=corrected`);
await desk.getByRole('row', { name: /Corrected/ }).filter({ hasText: 'Asha' }).last().getByRole('button', { name: 'Check' }).click();
async function approve(label, dated) {
  await sheet.getByRole('heading', { name: 'Personal documents' }).waitFor();

  const item = sheet.locator('li').filter({ has: desk.getByRole('button', { name: label }) }).first();
  const head = item.getByRole('button').first();
  if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
  await item.getByRole('button', { name: 'Approve', exact: true }).click();
  const box = desk.getByRole('dialog').last();
  if (dated) await box.getByLabel('Valid until').waitFor();
  await box.getByRole('button', { name: 'Yes, approve' }).click();
  await head.getByText('Approved', { exact: true }).waitFor();
}
await approve(/^Identity & Age Proof \(corrected\)/); await approve(/^Photo of the Member/); await approve(/^College ID/, true); await approve(/^Driving Licence/, true);
await sheet.getByRole('button', { name: 'Confirm phone' }).click(); await answer('Confirm number', 'Called, the member answered');
await sheet.getByText('Phone confirmed').first().waitFor();
await sheet.getByRole('button', { name: 'Approve member' }).click(); await answer('Yes, approve');
await sheet.getByRole('button', { name: 'Take a decision' }).waitFor();
for (const [label, dated] of [[/Photograph, front/], [/Photograph, rear/], [/Photograph, side/], [/Registration/, true], [/Insurance/, true], [/Pollution/, true]]) await approve(label, dated);
await sheet.getByRole('button', { name: 'Approve vehicle' }).click(); await answer('Yes, approve');
await sheet.getByText(/The approved licence has no class for this vehicle/).waitFor();
await phone.goto(`${SITE}/customer/ridemate/vehicles`);
await phone.getByText('Your licence does not cover this vehicle').waitFor();
await phone.goto(`${SITE}/customer/ridemate/verification`);
await send('Driving licence', await docs.photo('Driving licence with gear'), async (s) => { await s.getByLabel('Licence number').fill('AP3920110099999'); await s.getByRole('checkbox', { name: /MCWG/ }).check(); await s.locator('input[type=date]').fill(day(500)); });
ok('a licence without gear does not allow a motorcycle, and both sides see why');
await desk.reload();
const fresh = sheet.locator('li').filter({ has: desk.getByRole('button', { name: /^Driving Licence.*Waiting/ }) });
if (await fresh.getByRole('button').first().getAttribute('aria-expanded') !== 'true') await fresh.getByRole('button').first().click();
await fresh.getByRole('button', { name: 'Approve', exact: true }).click(); await answer('Yes, approve');
await sheet.getByText(/may publish rides with it/).waitFor();
await snap(desk, 'd-member-done');
ok('the reviewer approves every paper, the member and the vehicle on one page');

await phone.goto(`${SITE}/customer/ridemate/verification`);
for (const badge of ['Verified member', 'Verified student', 'Verified driver']) await phone.getByText(badge).first().waitFor();
await snap(phone, 'p-verified');
await phone.goto(`${SITE}/customer/ridemate/drive`);
await phone.getByRole('heading', { level: 1 }).waitFor();
await snap(phone, 'p-drive');
assert.equal(sql(`SELECT private.ride_driver_ready('${asha.id}', (SELECT id FROM public.ride_vehicles WHERE registration_number = '${plate}'), current_date)`), 't');
ok('the member sees all three badges, and the server says the driver is ready');
assert.deepEqual(faults, []);
await docs.close(); await browser.close(); await cleanup([asha, reviewer]);
console.log('Browser journey passed on the private backend');
