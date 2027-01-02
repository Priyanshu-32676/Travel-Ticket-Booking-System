// Many members at once against the private copy of the backend on this computer: answers a second, waiting times, errors, connections, processor and memory.
// It refuses any address that is not this computer. The numbers show slow queries and where it stops first; they are not a promise for the production server,
// which has other hardware and a network in between.
//   Start as described in browser_journey.mjs, with Docker, then: node supabase/tests/private/load.mjs [seconds per step] [members,members,…]
import { createHmac } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { licence, memberPapers, vehiclePapers } from '../ridemate_bootstrap.mjs';
import { DECLARATIONS, POLICY_VERSION } from '../../../src/content/ridemate/version.js';
import { ANON_KEY, legalBasis } from './world.mjs';

const { DB_URL, JWT_SECRET, API_URL = 'http://127.0.0.1:54321' } = process.env;
if (![DB_URL, API_URL].every((u) => ['127.0.0.1', 'localhost'].includes(new URL(u).hostname))) throw new Error('Only a private backend on this computer may be loaded');
const SECONDS = Number(process.argv[2] || 20), STEPS = (process.argv[3] || '10,50,100,250,500,1000').split(',').map(Number);
const psql = (q) => execFileSync('psql', [DB_URL, '-XqAt', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8', maxBuffer: 1 << 27 }).trim();
const id = (kind, i) => `10ad${kind}-0000-4000-8000-${String(i).padStart(12, '0')}`;
const MEMBERS = 5000, DRIVERS = 500, SPOTS = [[16.44, 80.62], [16.52, 80.62], [16.30, 80.44], [16.24, 80.65], [16.71, 81.10], [17.25, 80.15], [16.99, 81.78], [15.50, 80.05], [17.69, 83.22], [17.50, 78.37]];

legalBasis();
psql(`UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true, public_rides_enabled = true, bookings_enabled = true, chat_enabled = true, maintenance_mode = false;
  INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note) SELECT s, true, true, true, true, 'load test on this computer' FROM unnest(ARRAY['andhra pradesh', 'telangana']) s
    ON CONFLICT (state) DO UPDATE SET is_enabled = true, car_enabled = true, motorcycle_enabled = true, scooter_enabled = true;`);
if (psql(`SELECT count(*) FROM public.ride_members WHERE user_id::text LIKE '10ad0001%'`) === '0') {
  // Triggers and foreign keys rest during the bulk load, so every row is written complete.
  psql(`BEGIN; SET LOCAL session_replication_role = replica;
    CREATE TEMP TABLE spot AS SELECT ord - 1 AS n, lat, lon FROM (VALUES ${SPOTS.map(([a, b], i) => `(${i + 1}, ${a}, ${b})`)}) v(ord, lat, lon);
    CREATE FUNCTION pg_temp.u(k text, i bigint) RETURNS uuid LANGUAGE sql AS $$ SELECT ('10ad' || k || '-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid $$;
    INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change) SELECT pg_temp.u('0001', i), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'load' || i || '@private-test.example', now(), now(), now(), '{}', '{}', '', '', '', '' FROM generate_series(1, ${MEMBERS}) i;
    INSERT INTO public.profiles (id, full_name, phone) SELECT pg_temp.u('0001', i), 'Load ' || i, '8' || lpad(i::text, 9, '0') FROM generate_series(1, ${MEMBERS}) i ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) SELECT pg_temp.u('0001', i), 'customer' FROM generate_series(1, ${MEMBERS}) i ON CONFLICT DO NOTHING;
    INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, terms_accepted_at, terms_version, privacy_consent_at) SELECT pg_temp.u('0001', i), 'Load ' || i, 'active', 'approved', now(), now(), 'v1', now() FROM generate_series(1, ${MEMBERS}) i;
    INSERT INTO public.ride_vehicles (id, owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status) SELECT pg_temp.u('0002', i), pg_temp.u('0001', i), 'hatchback', 'Test', 'Load', 'AP39LD' || lpad(i::text, 4, '0'), 'White', 'Petrol', 5, 'approved' FROM generate_series(1, ${DRIVERS}) i;
    -- 6,000 rides in the next 14 days and 20,000 finished ones
    INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, pickup_state, destination_name, destination_address, destination_lat, destination_lon, destination_state, departure_at, estimated_arrival_at, route_distance_meters, route_duration_seconds, seats_offered, status, created_at)
      SELECT pg_temp.u('0003', i), pg_temp.u('0001', 1 + i % ${DRIVERS}), pg_temp.u('0002', 1 + i % ${DRIVERS}), 'Spot ' || a.n, 'Test', a.lat + random() * 0.02, a.lon + random() * 0.02, 'Andhra Pradesh', 'Spot ' || b.n, 'Test', b.lat + random() * 0.02, b.lon + random() * 0.02, 'Andhra Pradesh', t.at, t.at + interval '1 hour', 40000, 3600, 3, CASE WHEN i <= 6000 THEN 'PUBLISHED' ELSE 'COMPLETED' END, t.at - interval '3 days'
      FROM generate_series(1, 26000) i JOIN spot a ON a.n = i % 10 JOIN spot b ON b.n = (i + 1 + (i / 10) % 9) % 10 CROSS JOIN LATERAL (SELECT CASE WHEN i <= 6000 THEN now() + i * interval '3 minutes 20 seconds' + interval '1 hour' ELSE now() - (i - 6000) * interval '6 minutes' - interval '3 hours' END AS at) t;
    INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional) SELECT r.id, extensions.ST_Segmentize(extensions.ST_SetSRID(extensions.ST_MakeLine(extensions.ST_MakePoint(r.pickup_lon, r.pickup_lat), extensions.ST_MakePoint(r.destination_lon, r.destination_lat)), 4326), 0.002)::extensions.geography, false FROM public.rides r WHERE r.id::text LIKE '10ad0003%';
    INSERT INTO public.ride_bookings (id, ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, status, idempotency_key, expires_at, created_at, completed_at)
      SELECT pg_temp.u('0004', i), r.id, pg_temp.u('0001', ${DRIVERS + 1} + i % ${MEMBERS - DRIVERS}), 1, r.pickup_name, r.pickup_lat, r.pickup_lon, r.destination_name, r.destination_lat, r.destination_lon, 0, 1, CASE WHEN r.status = 'PUBLISHED' THEN 'CONFIRMED' ELSE 'COMPLETED' END, gen_random_uuid(), r.departure_at, r.created_at, CASE WHEN r.status = 'COMPLETED' THEN r.estimated_arrival_at END
      FROM generate_series(1, 30000) i JOIN public.rides r ON r.id = pg_temp.u('0003', 1 + (i * 7) % 26000);
    INSERT INTO public.ride_messages (booking_id, sender_id, body, created_at) SELECT pg_temp.u('0004', 1 + i % 30000), pg_temp.u('0001', 1 + i % ${MEMBERS}), 'Message ' || i, now() - i * interval '1 minute' FROM generate_series(1, 60000) i;
    INSERT INTO public.ride_notifications (user_id, event_type, title, body, is_read, created_at) SELECT pg_temp.u('0001', 1 + i % ${MEMBERS}), 'BOOKING_CONFIRMED', 'Seat confirmed', 'Test', i % 10 <> 0, now() - i * interval '30 seconds' FROM generate_series(1, 150000) i;
    COMMIT;`);
  psql(`BEGIN; SET LOCAL session_replication_role = replica; ${Array.from({ length: MEMBERS }, (_, i) => memberPapers(id('0001', i + 1)) + (i < DRIVERS ? licence(id('0001', i + 1)) + vehiclePapers(id('0001', i + 1), id('0002', i + 1)) : '')).join('\n')}; COMMIT;`);
  psql('ANALYZE');
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub) => { const t = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`; return `${t}.${createHmac('sha256', JWT_SECRET).update(t).digest('base64url')}`; };
const dir = mkdtempSync(join(tmpdir(), 'ride-load-'));
copyFileSync(new URL('./load.k6.js', import.meta.url), join(dir, 'load.k6.js'));
writeFileSync(join(dir, 'world.json'), JSON.stringify({
  url: API_URL, key: ANON_KEY, spots: SPOTS, policy: { version: POLICY_VERSION, declarations: DECLARATIONS.booking },
  // One in five is a driver
  people: Array.from({ length: 2000 }, (_, i) => token(id('0001', i % 5 ? DRIVERS + 1 + i * 2 : 1 + (i / 5) % DRIVERS))),
  rides: JSON.parse(psql(`SELECT json_agg(json_build_object('id', id, 'a', pickup_lat, 'b', pickup_lon, 'c', destination_lat, 'd', destination_lon)) FROM public.rides WHERE id::text LIKE '10ad0003%' AND status = 'PUBLISHED' AND departure_at > now() + interval '1 day'`)),
}));

const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' }).split('\n').find((n) => n.startsWith('supabase_db_'));
async function step(vus) {
  const run = spawn('docker', ['run', '--rm', '--network', 'host', '--user', String(process.getuid()), '-v', `${dir}:/load:ro`, '-e', `VUS=${vus}`, '-e', `FOR=${SECONDS}s`, 'grafana/k6', 'run', '--quiet', '/load/load.k6.js']);
  let out = '', err = '', done = false; const seen = { cpu: 0, mem: '', conn: 0, busy: 0 };
  run.stdout.on('data', (d) => { out += d; }); run.stderr.on('data', (d) => { err += d; });
  const end = new Promise((r) => { run.on('close', () => { done = true; r(); }); });
  while (!done) {
    await Promise.race([end, new Promise((r) => { setTimeout(r, 2000); })]);
    if (done) break;
    const [cpu, mem] = execFileSync('docker', ['stats', '--no-stream', '--format', '{{.CPUPerc}}|{{.MemUsage}}', DB], { encoding: 'utf8' }).trim().split('|');
    const [conn, busy] = psql("SELECT count(*), count(*) FILTER (WHERE state = 'active' AND pid <> pg_backend_pid()) FROM pg_stat_activity WHERE backend_type = 'client backend'").split('|').map(Number);
    if (parseFloat(cpu) > seen.cpu) Object.assign(seen, { cpu: parseFloat(cpu), mem: mem.split(' / ')[0] });
    seen.conn = Math.max(seen.conn, conn); seen.busy = Math.max(seen.busy, busy);
  }
  const m = JSON.parse(out), ms = (v) => Math.round(v), all = m.http_req_duration.values;
  const reasons = {};
  for (const [, why] of err.matchAll(/msg="(.*?)" source=console/g)) { const k = why.replace(/\\"/g, '"').replace(/.*?^(\w+ \d+).*?"message":"([^":]*).*/, '$1 $2'); reasons[k] = (reasons[k] ?? 0) + 1; }
  console.log(`\n${vus} members`);
  console.table(Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith('took_') && m[k].values.count).map(([k, { values: v }]) => [k.slice(5), { answers: v.count, 'middle ms': ms(v.med), 'p95 ms': ms(v['p(95)']), 'p99 ms': ms(v['p(99)']) }])));
  if (Object.keys(reasons).length) console.log('Refused or failed:', reasons);
  return { members: vus, 'answers/s': +m.http_reqs.values.rate.toFixed(1), 'average ms': ms(all.avg), 'middle ms': ms(all.med), 'p95 ms': ms(all['p(95)']), 'p99 ms': ms(all['p(99)']), 'server errors %': +(m.server_failed.values.rate * 100).toFixed(2), 'refused by a rule %': +(m.rule_refused.values.rate * 100).toFixed(2), 'database processor %': Math.round(seen.cpu), 'database memory': seen.mem, connections: seen.conn, 'busy connections': seen.busy };
}
const rows = [];
for (const vus of STEPS) rows.push(await step(vus));
console.log(`\nSummary: ${SECONDS} seconds for each step, a pause of 2 to 8 seconds between two questions of one member`);
console.table(rows);
