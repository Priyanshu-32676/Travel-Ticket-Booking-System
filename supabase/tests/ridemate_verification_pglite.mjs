// Member, student, driver and vehicle verification: what is asked for, who decides, what blocks a ride, and what happens when a paper ends.
// Uploads run as service_role and everything else as authenticated, so a missing right fails here.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, cacheRoute, migrations, sealed } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
await db.exec('ALTER ROLE service_role BYPASSRLS');

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DEV, STU, OTHER, REV, REV2, PLAIN] = [1, 2, 3, 4, 5, 6].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function role(name, user, sql, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user ?? ''}'; SET ROLE ${name};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
}
const call = async (user, expr, params) => (await role('authenticated', user, `SELECT ${expr} AS r`, params))[0]?.r;
const fails = (promise, re) => assert.rejects(() => promise, re);
const ok = (m) => console.log(`PASS: ${m}`);
const day = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
let files = 0;
const send = async (owner, details, hash = `h${files + 1}`) => {
  files += 1;
  return (await role('service_role', null, 'SELECT public.save_ride_upload($1, $2, $3, $4, $5, $6, $7) AS r', [owner, details, `${owner}/${files}.jpg`, 'my photo<1>.jpg', 'image/jpeg', 1000, hash]))[0].r;
};
const decide = (doc, decision, reason = null, until = null, who = REV) => call(who, 'public.review_ride_document($1, $2, $3, $4)', [doc, decision, reason, until]);
const mine = (u) => call(u, 'public.get_my_ride_verification()');
const item = (list, name) => list.find((c) => c.item === name);
const notices = (u) => root('SELECT title t, body b, link l FROM public.ride_notifications WHERE user_id = $1 ORDER BY created_at DESC, id', [u]);

for (const [u, n] of [[DEV, 'Dev Kumar'], [STU, 'Sita Rao'], [OTHER, 'Omar Z'], [REV, 'Reviewer One'], [REV2, 'Reviewer Two'], [PLAIN, 'Plain Admin']]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root('INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone', [u, n, '9000000001']);
}
for (const u of [REV, REV2, PLAIN]) await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [u]);
await root('UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true, public_rides_enabled = true');

// --- Registration
const person = { legal_name: 'Dev  Kumar', date_of_birth: '1995-05-05', city: 'Vijayawada', state: 'Andhra Pradesh', member_category: 'working_professional', accept_safety: true };
const join = (u, name, d) => call(u, `public.register_ride_member($1, 'v1', true, true, $2)`, [name, d]);
await fails(join(DEV, 'Dev', { ...person, date_of_birth: day(-17 * 365) }), /UNDER_AGE/);
await fails(join(DEV, 'Dev', { ...person, date_of_birth: '1995-02-31' }), /real date of birth/);
await fails(join(DEV, 'Dev', { ...person, accept_safety: false }), /safety rules/);
await fails(join(DEV, 'Rahul', person), /part of your full name/);
await fails(join(DEV, 'Dev', { ...person, member_category: 'boss' }), /Choose what you do/);
await join(DEV, 'Dev', person);
const student = { ...person, legal_name: 'Sita Rao', member_category: 'college_student' };
await fails(join(STU, 'Sita', student), /college, roll number and course/);
await fails(join(STU, 'Sita', { ...student, college_name: 'Test College', roll_number: 'T1', course: 'B.Tech', academic_year: 2, graduation_year: 1999 }), /year you finish/);
const college = { college_name: 'Test College', roll_number: 't-101', course: 'B.Tech', academic_year: 2, graduation_year: new Date().getFullYear() + 2 };
await join(STU, 'Sita', { ...student, ...college });
assert.equal((await mine(DEV)).profile.legal_name, 'Dev Kumar');
assert.deepEqual((await mine(DEV)).student_checks, []);
assert.deepEqual((await mine(STU)).student_checks.map((c) => [c.item, c.status]).sort(), [['college_id', 'not_submitted'], ['student_details', 'approved']]);
ok('registration needs a real adult with full details; college questions apply only to students');

// --- Uploads: what the database refuses
await root(`UPDATE public.ride_feature_flags SET expiry_reminder_days = '{30,15,7,1}'`);
const idCard = { doc_category: 'identity_age', doc_type: 'aadhaar_masked', masked: 'true' };
await fails(send(DEV, idCard), /UPLOAD_PAUSED/);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true), ($2, true)', [REV, REV2]);
for (const [bad, why] of [[{ ...idCard, masked: null }, /masked Aadhaar/], [{ ...idCard, doc_type: 'library' }, /which ID/], [{ doc_category: 'identity_age', doc_type: 'passport' }, /valid/], [{ doc_category: 'selfie' }, /Unknown document/],
  [{ doc_category: 'driving_licence', licence_classes: ['LMV'], expires_at: day(90) }, /licence number/], [{ doc_category: 'driving_licence', doc_number: 'AP39 2011 0012345', expires_at: day(90) }, /vehicle classes/],
  [{ doc_category: 'driving_licence', doc_number: 'AP3920110012345', licence_classes: ['LMV'] }, /valid/], [{ doc_category: 'driving_licence', doc_number: 'AP3920110012345', licence_classes: ['LMV'], expires_at: day(-1) }, /already expired/],
  [{ doc_category: 'insurance', expires_at: day(90) }, /vehicle this belongs to/], [{ doc_category: 'college_id' }, /college details/]]) await fails(send(DEV, bad), why);
await fails(send(OTHER, idCard), /Membership required/);
await fails(call(DEV, 'public.save_ride_upload($1, $2, $3, $4, $5, $6, $7)', [DEV, idCard, 'x', 'x', 'image/jpeg', 1, 'x']), /permission denied/);
assert.equal((await call(DEV, 'public.check_ride_upload($1)', [idCard])).doc_type, 'aadhaar_masked');
await fails(role('service_role', null, 'SELECT * FROM public.ride_documents'), /permission denied/);
await fails(role('service_role', null, `UPDATE public.ride_documents SET status = 'approved'`), /permission denied/);
await fails(role('authenticated', DEV, `UPDATE public.ride_documents SET status = 'approved'`), /permission denied/);
await fails(role('authenticated', DEV, `INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, status) VALUES ('${DEV}', 'identity_age', 'q', 'q', 'image/jpeg', 1, 'approved')`), /permission denied/);
await fails(role('authenticated', DEV, `UPDATE public.ride_members SET membership_status = 'active'`), /permission denied/);
await fails(root(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, doc_number) VALUES ($1, 'identity_age', 'n', 'n', 'image/jpeg', 1, '123412341234')`, [DEV]), /no_identity_number/);
const { document_id: devId } = await send(DEV, idCard);
assert.equal((await root('SELECT file_name f FROM public.ride_documents WHERE id = $1', [devId]))[0].f, 'my photo_1_.jpg');
await fails(send(DEV, idCard, `h${files}`), /already sent this file/);
ok('only the upload function can save a document, always as pending; an ID number is never stored and the same file is refused');

// --- Who may look
const seen = async (u) => (await role('authenticated', u, 'SELECT count(*)::int c FROM public.ride_documents'))[0].c;
assert.deepEqual([await seen(DEV), await seen(OTHER), await seen(PLAIN), await seen(REV)], [1, 0, 0, 1]);
for (const table of ['ride_members', 'ride_student_profiles', 'ride_vehicles', 'ride_verification_audit']) assert.equal((await role('authenticated', PLAIN, `SELECT * FROM public.${table}`)).length, 0, table);
for (const u of [OTHER, PLAIN]) await fails(call(u, 'public.open_ride_document($1)', [devId]), /NOT_FOUND/);
for (const f of ['get_ride_review_counts()', `get_ride_review_queue('identity')`, `get_ride_admin_member('${DEV}')`]) await fails(call(PLAIN, `public.${f}`), /FORBIDDEN_ROLE/);
assert.ok((await call(DEV, 'public.open_ride_document($1)', [devId])).file_path);
await call(REV, 'public.open_ride_document($1)', [devId]);
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_verification_audit WHERE action = 'OPEN_DOCUMENT' AND actor_id = $1`, [REV]))[0].c, 1);
await fails(root(`UPDATE public.ride_verification_audit SET reason = 'x'`), /AUDIT_LOCKED/);
await fails(root('DELETE FROM public.ride_verification_audit'), /AUDIT_LOCKED/);
ok('documents open only for the owner and a designated reviewer, every opening is recorded, and history cannot be rewritten');

// --- Member review, item by item
await fails(call(REV, `public.review_ride_membership($1, 'active')`, [DEV]), /IDENTITY_REQUIRED/);
await call(REV, 'public.claim_ride_document($1)', [devId]);
assert.equal(item((await mine(DEV)).member, 'identity').status, 'under_review');
const [queued] = (await role('authenticated', REV, `SELECT public.get_ride_review_queue('identity') r`)).map((x) => x.r);
assert.deepEqual([queued.owner, queued.reviewer, queued.applicant_category, queued.missing.sort()], ['Dev Kumar', 'Reviewer One', 'working_professional', ['identity', 'membership', 'phone', 'profile_photo']]);
await fails(decide(devId, 'rejected', 'bad'), /reason/);
await fails(decide(devId, 'suspended', 'Not approved yet'), /INVALID_STATUS/);
await decide(devId, 'rejected', 'The first 8 digits are visible');
assert.equal(item((await mine(DEV)).member, 'identity').reason, 'The first 8 digits are visible');
const wrong = (await root('SELECT content_hash h FROM public.ride_documents WHERE id = $1', [devId]))[0].h;
await fails(send(DEV, idCard, wrong), /same file that was not approved/);
const { document_id: devId2 } = await send(DEV, { doc_category: 'identity_age', doc_type: 'voter_id' });
assert.equal((await root('SELECT status s FROM public.ride_documents WHERE id = $1', [devId]))[0].s, 'replaced');
const [again] = (await role('authenticated', REV, `SELECT public.get_ride_review_queue('corrected') r`)).map((x) => x.r);
assert.deepEqual([again.id, again.corrected], [devId2, true]);
assert.ok((await notices(REV)).some((n) => n.t === 'Corrected document to check' && n.l.includes(DEV)));
await fails(send(DEV, idCard, wrong), /same file that was not approved/);
await decide(devId2, 'approved');
await fails(decide(devId2, 'approved'), /INVALID_STATUS/);
await fails(call(REV, `public.review_ride_membership($1, 'active')`, [DEV]), /ITEMS_REQUIRED: Still missing: phone number, profile photo/);
await decide((await send(DEV, { doc_category: 'profile_photo' })).document_id, 'approved');
await call(REV, `public.confirm_ride_member_phone($1, 'Called and matched')`, [DEV]);
assert.equal((await mine(DEV)).badges.member, false, 'approved items alone do not make a member');
await call(REV, `public.review_ride_membership($1, 'active')`, [DEV]);
assert.equal((await mine(DEV)).badges.member, true);
await root(`UPDATE public.profiles SET phone = '9000000002' WHERE id = $1`, [DEV]);
assert.equal(item((await mine(DEV)).member, 'phone').status, 'pending', 'another number is not the number that was checked');
await root(`UPDATE public.profiles SET phone = '9000000001' WHERE id = $1`, [DEV]);
const audit = (await role('authenticated', REV, `SELECT item, previous_status p, new_status n, reason r, actor_id a FROM public.ride_verification_audit WHERE entity_id = $1 AND action = 'REVIEW_DOCUMENT_REJECTED'`, [devId]))[0];
assert.deepEqual(audit, { item: 'identity_age', p: 'under_review', n: 'rejected', r: 'The first 8 digits are visible', a: REV });
assert.ok(!JSON.stringify((await mine(DEV)).history).match(/OPEN_DOCUMENT|START_REVIEW/) && !JSON.stringify(await mine(DEV)).includes(REV));
ok('a member is verified only when identity, photo, phone and details are approved one by one; a refused ID can be corrected');

// --- Student
await fails(send(DEV, { doc_category: 'college_id' }), /college details/);
const { document_id: card } = await send(STU, { doc_category: 'college_id' });
await fails(decide(card, 'approved'), /VALID_UNTIL_REQUIRED/);
await fails(decide(card, 'approved', null, day(6 * 365)), /up to 5 years/);
await decide(card, 'approved', null, day(200));
assert.equal((await mine(STU)).badges.student, false, 'a student badge also needs an approved membership');
await decide((await send(STU, { ...idCard })).document_id, 'approved');
await decide((await send(STU, { doc_category: 'profile_photo' })).document_id, 'approved');
await call(REV, `public.confirm_ride_member_phone($1, 'Called and matched')`, [STU]);
await call(REV, `public.review_ride_membership($1, 'active')`, [STU]);
assert.equal((await mine(STU)).badges.student, true);
await call(STU, `public.update_ride_profile('Sita', $1)`, [{ ...student, ...college, academic_year: 3 }]);
assert.equal((await mine(STU)).badges.student, true);
await call(STU, `public.update_ride_profile('Sita', $1)`, [{ ...student, ...college, roll_number: 'T-999' }]);
assert.deepEqual([(await mine(STU)).badges.student, (await mine(STU)).badges.member], [false, true]);
await decide(card, 'approved');
await decide(card, 'suspended', 'College says the student left');
assert.equal(item((await mine(STU)).student_checks, 'college_id').status, 'suspended');
await decide(card, 'approved');
assert.ok((await root(`SELECT 1 FROM public.ride_verification_audit WHERE action = 'RESTORE_DOCUMENT'`)).length);
const publicView = (await root('SELECT private.ride_public_person($1) r', [STU]))[0].r;
assert.ok(publicView.student && !JSON.stringify(publicView).match(/Test College|T-999|Rao/));
await call(STU, `public.update_ride_profile('Sita', $1)`, [{ ...student, ...college, roll_number: 'T-999', legal_name: 'Sita Devi Rao' }]);
assert.deepEqual([(await mine(STU)).badges.member, (await mine(STU)).profile.membership_status], [false, 'pending'], 'a new name is checked again');
ok('the student badge needs an approved college ID with an end date and never shows college or roll number to others');

// --- Vehicles
const add = (u, plate, type = 'motorcycle', cap = 2, d = { manufacturing_year: 2020 }) => call(u, `public.register_ride_vehicle($1, 'Honda', 'Shine', $2, 'Black', 'Petrol', $3, $4)`, [type, plate, cap, d]);
for (const bad of ['AP39', 'ZZ39AB1234', '12A3456789', 'AP39AB12345']) await fails(add(DEV, bad), /number plate/);
await fails(add(DEV, 'AP39AB1234', 'motorcycle', 3), /capacity_check/);
await fails(add(DEV, 'AP39AB1234', 'motorcycle', 2, { manufacturing_year: 2150 }), /year the vehicle was made/);
for (const good of ['22BH1234AA', 'APVAAB1234', 'DL1CAB1234', 'T0724AP1234AB']) assert.equal((await root('SELECT private.ride_plate_ok($1) r', [good]))[0].r, true, good);
const { vehicle_id: bike, registration_number: plate } = await add(DEV, 'ap 39-ab 1234');
assert.equal(plate, 'AP39AB1234');
await fails(add(DEV, 'AP39AB1234'), /already added/);
assert.equal((await add(STU, 'AP39AB1234')).conflict, true);
const [clash] = (await role('authenticated', REV, `SELECT public.get_ride_review_queue('conflicts') r`)).map((x) => x.r);
assert.deepEqual([clash.owner, clash.claimant], ['Dev', 'Sita']);
await call(REV, `public.resolve_ride_registration_conflict($1, false, 'RC shows Dev Kumar as owner')`, [clash.id]);
assert.ok((await notices(STU)).some((n) => n.t === 'Number plate checked'));
ok('plates are cleaned and checked, and a plate entered twice goes to a reviewer');

const paper = (cat, extra = {}) => ({ doc_category: cat, vehicle_id: bike, ...extra });
await fails(send(STU, paper('rc', { expires_at: day(900) })), /Vehicle unavailable/);
const sent = {};
for (const [k, d] of [['rc', paper('rc', { expires_at: day(900) })], ['insurance', paper('insurance', { expires_at: day(20) })], ['pollution', paper('pollution', { expires_at: day(100) })],
  ['front', paper('vehicle_photo', { side: 'front' })], ['rear', paper('vehicle_photo', { side: 'rear' })]]) sent[k] = (await send(DEV, d)).document_id;
await fails(send(DEV, paper('vehicle_photo')), /which side/);
for (const k of Object.keys(sent)) await decide(sent[k], 'approved');
await fails(call(REV, `public.review_ride_vehicle($1, 'approved')`, [bike]), /ITEMS_REQUIRED: Still missing: side photo/);
const { code } = await call(DEV, 'public.start_ride_photo_code($1)', [bike]);
assert.match(code, /^YS\d{4}$/);
const side = await send(DEV, paper('vehicle_photo', { side: 'side' }));
assert.equal(side.challenge_code, code);
await decide(side.document_id, 'approved');
await call(REV, `public.request_ride_document($1, $2, 'additional', NULL, 'Send the owner''s written permission')`, [DEV, bike]);
await fails(call(REV, `public.review_ride_vehicle($1, 'approved')`, [bike]), /has not arrived/);
await send(DEV, paper('additional'));
await call(REV, `public.review_ride_vehicle($1, 'approved')`, [bike]);
await fails(call(REV, `public.review_ride_vehicle($1, 'done')`, [bike]), /Unknown decision/);
ok('a vehicle stays pending until RC, insurance, pollution, all three photos and every requested paper are approved');

// --- Driver
const ready = async (on = day(0), v = bike) => (await root('SELECT private.ride_driver_ready($1, $2, $3) r', [DEV, v, on]))[0].r;
assert.equal(await ready(), false);
const lic = (classes, extra = {}) => ({ doc_category: 'driving_licence', doc_number: sealed('AP3920110012345'), doc_number_hint: '•••2345', doc_number_hash: 'mark-1', licence_classes: classes, expires_at: day(300), ...extra });
const { document_id: carOnly } = await send(DEV, lic(['LMV']));
await decide(carOnly, 'approved');
await call(DEV, 'public.accept_ride_driver_rules()');
assert.equal(await ready(), false, 'a car licence does not allow a motorcycle');
const { document_id: both } = await send(DEV, lic(['MCWG', 'LMV']));
assert.equal(item((await mine(DEV)).driver, 'driving_licence').renewal, 'pending');
await decide(both, 'approved');
assert.equal((await root('SELECT status s FROM public.ride_documents WHERE id = $1', [carOnly]))[0].s, 'replaced');
assert.equal(await ready(), true);
assert.equal((await mine(DEV)).badges.driver, true);
assert.equal((await notices(DEV)).filter((n) => n.t === 'You are a verified driver').length, 1);
assert.deepEqual([await ready(day(20)), await ready(day(21))], [true, false], 'the insurance ends on day 20');
assert.equal((await root(`SELECT private.ride_licence_fits(ARRAY['MCWOG'], 'scooter') a, private.ride_licence_fits(ARRAY['MCWOG'], 'motorcycle') b, private.ride_licence_fits(NULL, 'sedan') c`))[0].b, false);
await root(`UPDATE public.ride_vehicles SET fuel_type = 'Electric', vehicle_type = 'electric_motorcycle' WHERE id = $1`, [bike]);
assert.equal((await mine(DEV)).vehicles[0].checks.find((c) => c.item === 'pollution').required, false);
await root(`UPDATE public.ride_vehicles SET fuel_type = 'Petrol', vehicle_type = 'motorcycle' WHERE id = $1`, [bike]);
ok('a driver needs the right licence class, the safety rules and papers valid on the day of the ride');

// --- A published ride when a paper ends
await call(REV, `public.set_ride_region('Andhra Pradesh', true, true, true, true, 'Only inside this test')`);
const A = [16.5, 80.6], B = [16.3, 80.4];
await cacheRoute(db, [A, B], { seconds: 3600, metres: 40000 });
const ride = async (days) => {
  const { ride_id: r } = await call(DEV, `public.create_ride($1, 'A', 'A', 16.5, 80.6, 'B', 'B', 16.3, 80.4, now() + make_interval(days => $2), 1, 1)`, [bike, days]);
  await call(DEV, `public.configure_ride($1, NULL, '{"pickup_state":"Andhra Pradesh","destination_state":"Andhra Pradesh"}')`, [r]);
  return r;
};
await fails(ride(25).then((r) => call(DEV, 'public.publish_ride($1)', [r])), /DRIVER_NOT_READY/);
const live = await ride(10);
await call(DEV, 'public.publish_ride($1)', [live]);
const job = async () => (await root('SELECT public.check_ride_document_expiries() r'))[0].r;
assert.deepEqual(await job(), { expired: 0, reminded: 1, flagged_rides: 0 });
assert.equal((await job()).reminded, 0, 'the same reminder is not sent twice');
for (const [left, count] of [[14, 1], [10, 0], [6, 1], [1, 1], [0, 0]]) {
  await root('UPDATE public.ride_documents SET expires_at = $1 WHERE id = $2', [day(left), sent.insurance]);
  assert.equal((await job()).reminded, count, `${left} days left`);
}
await root('UPDATE public.ride_documents SET expires_at = $1 WHERE id = $2', [day(-1), sent.insurance]);
assert.equal(await ready(), false, 'an ended paper blocks at once, before the job runs');
await fails(ride(3).then((r) => call(DEV, 'public.publish_ride($1)', [r])), /DRIVER_NOT_READY/);
assert.deepEqual(await job(), { expired: 1, reminded: 0, flagged_rides: 1 });
const flagged = async () => (await root('SELECT status s, needs_review n FROM public.rides WHERE id = $1', [live]))[0];
assert.deepEqual(await flagged(), { s: 'PUBLISHED', n: true });
assert.equal((await call(REV, 'public.get_ride_review_counts()')).rides, 1);
assert.equal(item((await mine(DEV)).vehicles[0].checks, 'insurance').status, 'expired');
assert.ok((await notices(DEV)).some((n) => n.t === 'Document expired' && n.l === `/customer/ridemate/vehicles#v${bike}`));
const { document_id: fresh } = await send(DEV, paper('insurance', { expires_at: day(365) }));
assert.equal((await flagged()).n, true, 'a new copy counts only after it is approved');
await decide(fresh, 'approved');
assert.deepEqual(await flagged(), { s: 'PUBLISHED', n: false });
ok('reminders at 30, 15, 7 and 1 days go out once; an ended paper blocks new rides, flags the published one and clears after renewal');

// --- Fresh photo, suspension, corrections
await call(REV, `public.request_ride_document($1, $2, 'vehicle_photo', 'rear', 'Show the plate with today''s code', true)`, [DEV, bike]);
await fails(call(REV, `public.request_ride_document($1, $2, 'vehicle_photo', 'rear', 'Show the plate again')`, [DEV, bike]), /ALREADY_REQUESTED/);
assert.deepEqual([await ready(), (await flagged()).n], [false, true]);
await root(`UPDATE public.ride_vehicles SET photo_code_expires_at = now() - interval '1 minute' WHERE id = $1`, [bike]);
await send(DEV, paper('vehicle_photo', { side: 'rear' }));
assert.equal((await mine(DEV)).requests.length, 1, 'a photo without a valid code does not answer the request');
await call(DEV, 'public.start_ride_photo_code($1)', [bike]);
await decide((await send(DEV, paper('vehicle_photo', { side: 'rear' }))).document_id, 'approved');
assert.deepEqual([await ready(), (await mine(DEV)).requests.length], [true, 0]);
await call(REV, `public.review_ride_vehicle($1, 'suspended', 'Accident damage reported')`, [bike]);
assert.equal(await ready(), false);
await fails(send(DEV, paper('rc', { expires_at: day(900) })), /Vehicle unavailable/);
await fails(call(DEV, `public.update_ride_vehicle($1, '{"vehicle_colour":"Red"}')`, [bike]), /suspended/);
// New rule: a vehicle that a published ride depends on cannot be removed. Once the ride is gone, it can.
await fails(call(DEV, 'public.deactivate_ride_vehicle($1)', [bike]), /VEHICLE_IN_USE/);
await root(`UPDATE public.rides SET departure_at = departure_at - interval '1 year', estimated_arrival_at = estimated_arrival_at - interval '1 year' WHERE vehicle_id = $1`, [bike]);
await call(DEV, 'public.deactivate_ride_vehicle($1)', [bike]);
await root(`UPDATE public.rides SET departure_at = departure_at + interval '1 year', estimated_arrival_at = estimated_arrival_at + interval '1 year' WHERE vehicle_id = $1`, [bike]);
assert.equal((await add(DEV, 'AP39AB1234')).conflict, true, 'a suspended vehicle cannot come back by adding it again');
await root('UPDATE public.ride_vehicles SET is_active = true WHERE id = $1', [bike]);
await call(REV, `public.review_ride_vehicle($1, 'approved')`, [bike]);
assert.equal(await ready(), true);
await call(DEV, `public.update_ride_vehicle($1, '{"has_ac":false}')`, [bike]);
assert.equal(await ready(), true);
await call(DEV, `public.update_ride_vehicle($1, '{"vehicle_colour":"Red"}')`, [bike]);
assert.equal(await ready(), false, 'a new colour is checked again');
await call(DEV, `public.update_ride_vehicle($1, '{"registration_number":"AP39AB4321"}')`, [bike]);
assert.equal(item((await mine(DEV)).vehicles[0].checks, 'rc').status, 'resubmission_required');
ok('fresh photos need a valid code; suspended or changed vehicles cannot be used until a reviewer approves them again');

await call(REV, `public.suspend_ride_member($1, 'Report under investigation')`, [DEV]);
await fails(send(DEV, idCard), /Membership required/);
await fails(call(DEV, `public.update_ride_profile('Dev', $1)`, [person]), /not open/);
await root(`UPDATE public.ride_documents SET status = 'suspended' WHERE owner_id = $1 AND doc_category = 'identity_age' AND status = 'approved'`, [DEV]);
assert.equal((await call(REV, `public.reinstate_ride_member($1, 'Report was wrong')`, [DEV])).membership_status, 'pending', 'bringing someone back does not skip a check');
await root(`INSERT INTO public.ride_members (user_id, display_name, terms_accepted_at, terms_version, privacy_consent_at) VALUES ($1, 'Rev', now(), 'v1', now())`, [REV]);
const own = await send(REV, idCard);
await fails(decide(own.document_id, 'approved'), /FORBIDDEN_SELF_VERIFICATION/);
await fails(call(REV, 'public.claim_ride_document($1)', [own.document_id]), /FORBIDDEN_SELF_VERIFICATION/);
await fails(decide(own.document_id, 'approved', null, null, PLAIN), /FORBIDDEN_ROLE/);
await fails(role('authenticated', DEV, `UPDATE public.ride_notifications SET title = 'x'`), /permission denied/);
await role('authenticated', DEV, 'UPDATE public.ride_notifications SET is_read = true');
await db.exec('SET ROLE anon');
for (const f of ['get_my_ride_verification()', 'get_ride_review_counts()', `check_ride_upload('{}')`]) await fails(db.query(`SELECT public.${f}`), /permission denied/);
await db.exec('RESET ROLE');
ok('suspension closes every door, nobody reviews themselves, and visitors can call none of this');
await db.close();
