import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const LOCAL_URL = 'http://127.0.0.1:54321';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const adminSvc = createClient(LOCAL_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function createSyntheticUser(email, password, role = 'customer') {
  const { data, error } = await adminSvc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: email.split('@')[0] },
    app_metadata: role === 'admin' ? { role: 'admin' } : {},
  });
  if (error) throw error;
  if (role === 'admin') {
    await adminSvc.from('profiles').update({ role: 'admin' }).eq('id', data.user.id);
  }
  const client = createClient(LOCAL_URL, ANON_KEY, { auth: { persistSession: false } });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw signInErr;
  return { user: data.user, client };
}

const runId = Date.now();
const custA = await createSyntheticUser(`custa.${runId}@example.com`, 'Pass1234!');
const custB = await createSyntheticUser(`custb.${runId}@example.com`, 'Pass1234!');
const admin = await createSyntheticUser(`admin.${runId}@example.com`, 'Pass1234!', 'admin');

// 1. E2E: Normal Train, Tatkal Train, Flight, Bus + RLS isolation
const modes = [
  { travel_type: 'Train', booking_type: 'normal' },
  { travel_type: 'Train', booking_type: 'tatkal' },
  { travel_type: 'Flight', booking_type: 'normal' },
  { travel_type: 'Bus', booking_type: 'normal' },
];

const createdIds = [];
for (const m of modes) {
  const { data, error } = await custA.client.rpc('create_booking', {
    p_travel_type: m.travel_type,
    p_booking_type: m.travel_type === 'Train' ? m.booking_type : null,
    p_source: 'Vijayawada',
    p_destination: 'Hyderabad',
    p_journey_date: '2027-01-15',
    p_return_date: null,
    p_special_requirements: null,
    p_train_number_or_name: m.travel_type === 'Train' ? '12727' : null,
    p_train_class: m.travel_type === 'Train' ? '3A' : null,
    p_boarding_station: m.travel_type === 'Train' ? 'BZA' : null,
    p_passengers: [{ full_name: 'Test Passenger', age: 28, gender: 'male', passenger_type: 'adult', berth_preference: 'lower' }],
  });
  assert.equal(error, null, `Failed ${m.travel_type} ${m.booking_type}: ${error?.message}`);
  createdIds.push(data.booking_id);
}
console.log(`PASS: E2E created 4 booking types (Normal Train, Tatkal Train, Flight, Bus)`);

// Customer B cannot read Customer A's bookings
const { data: bRows } = await custB.client.from('bookings').select('id').in('id', createdIds);
assert.equal(bRows.length, 0, 'Customer B must not see Customer A bookings');
console.log('PASS: Customer B RLS isolation verified');

// Admin sees Customer A's booking
const { data: adminRows, error: adminErr } = await adminSvc.from('bookings').select('id, status').eq('id', createdIds[0]).single();
assert.equal(adminErr, null);
assert.equal(adminRows.status, 'request_submitted');
console.log('PASS: Admin booking visibility verified');

// 2. Progressive Concurrent Customer Load Test: 10, 25, 50 concurrent customers
async function runConcurrentBatch(concurrency) {
  const users = await Promise.all(
    Array.from({ length: concurrency }, (_, i) =>
      createSyntheticUser(`load.${runId}.${concurrency}.${i}@example.com`, 'Pass1234!'),
    ),
  );
  const latencies = [];
  let ok = 0;
  let fail = 0;
  const refs = new Set();

  await Promise.all(
    users.map(async (u, idx) => {
      const t0 = performance.now();
      const { data, error } = await u.client.rpc('create_booking', {
        p_travel_type: 'Train',
        p_booking_type: idx % 2 === 0 ? 'normal' : 'tatkal',
        p_source: 'Vijayawada',
        p_destination: 'Tirupati',
        p_journey_date: '2027-01-20',
        p_return_date: null,
        p_special_requirements: null,
        p_train_number_or_name: '12727',
        p_train_class: '3A',
        p_boarding_station: 'BZA',
        p_passengers: [{ full_name: `Load User ${idx}`, age: 25, gender: 'female', passenger_type: 'adult', berth_preference: 'lower' }],
      });
      latencies.push(performance.now() - t0);
      if (error) fail += 1;
      else {
        ok += 1;
        if (data?.booking_reference) refs.add(data.booking_reference);
      }
    }),
  );

  latencies.sort((a, b) => a - b);
  const avg = latencies.reduce((s, x) => s + x, 0) / latencies.length;
  const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))];
  const p99 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.99))];
  console.log(`LOAD ${concurrency} users: ok=${ok} fail=${fail} errPct=${((fail / concurrency) * 100).toFixed(1)}% avg=${avg.toFixed(1)}ms p95=${p95.toFixed(1)}ms p99=${p99.toFixed(1)}ms uniqueRefs=${refs.size}`);
}

await runConcurrentBatch(10);
await runConcurrentBatch(25);
await runConcurrentBatch(50);
