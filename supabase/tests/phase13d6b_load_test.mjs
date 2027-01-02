import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
if (!SUPABASE_URL.includes('127.0.0.1') && !SUPABASE_URL.includes('localhost')) {
  throw new Error('SAFETY_ABORT: Load test only runs against local Supabase');
}
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY environment variables (from `supabase status`)');
}

const serviceClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runTier(concurrency) {
  const runId = Date.now();
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);

  // Prepare synthetic authenticated customers
  const clients = await Promise.all(
    Array.from({ length: concurrency }, async (_, i) => {
      const email = `load_${concurrency}_${runId}_${i}@example.com`;
      const password = 'LoadTestPassword123!';
      await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `Load User ${i}`, mobile_number: `98000${String(i).padStart(5, '0')}` },
      });
      const c = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await c.auth.signInWithPassword({ email, password });
      return c;
    })
  );

  // Execute concurrent create_booking calls
  const results = await Promise.all(
    clients.map(async (c, i) => {
      const t0 = performance.now();
      const { data, error } = await c.rpc('create_booking', {
        p_travel_type: 'Train',
        p_source: 'Vijayawada',
        p_destination: 'Hyderabad',
        p_journey_date: futureDate,
        p_return_date: null,
        p_special_requirements: null,
        p_passengers: [{ full_name: `Pax ${i}`, age: 25, gender: 'male', passenger_type: 'adult' }],
        p_booking_type: 'normal',
        p_train_number_or_name: '12727',
        p_train_class: '3A',
        p_boarding_station: 'Vijayawada',
      });
      const ms = Math.round(performance.now() - t0);
      const id = typeof data === 'string' ? data : (data?.id || data?.booking_id);
      return { ok: !error && Boolean(id), id, ms, error: error?.message };
    })
  );

  const successes = results.filter((r) => r.ok);
  const failures = results.filter((r) => !r.ok);
  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  const uniqueIds = new Set(successes.map((s) => s.id));

  console.log(JSON.stringify({
    concurrency,
    total: results.length,
    success: successes.length,
    failed: failures.length,
    errorPct: Number(((failures.length / results.length) * 100).toFixed(2)),
    avgMs: avg,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    uniqueBookings: uniqueIds.size,
    duplicates: successes.length - uniqueIds.size,
  }));
}

async function main() {
  for (const tier of [10, 25, 50]) {
    await runTier(tier);
  }
}

main().catch((err) => {
  console.error('LOAD TEST FAILED:', err);
  process.exit(1);
});
