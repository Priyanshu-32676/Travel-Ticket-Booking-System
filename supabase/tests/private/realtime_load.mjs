// How many open live connections the private backend carries, how long a chat message takes to all of them, and what happens at the limit.
// Each member listens as the booking page does. Only on this computer.  node supabase/tests/private/realtime_load.mjs [50,100,200,250]   (after load.mjs)
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, sql } from './world.mjs';

const { JWT_SECRET, API_URL = 'http://127.0.0.1:54321' } = process.env;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub) => { const t = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`; return `${t}.${createHmac('sha256', JWT_SECRET).update(t).digest('base64url')}`; };
const at = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] ?? '-';
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const bookings = JSON.parse(sql("SELECT json_agg(x) FROM (SELECT DISTINCT ON (b.passenger_id) b.id, b.ride_id, b.passenger_id AS p FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.status = 'CONFIRMED' AND b.id::text LIKE '10ad%' LIMIT 1000) x"));
const table = [];
for (const n of (process.argv[2] || '50,100,200,250').split(',').map(Number)) {
  assert.ok(bookings.length >= n, 'run load.mjs first');
  const joined = [], late = [], failed = new Map(), got = new Map(), sent = new Map();
  const people = bookings.slice(0, n).map((b) => ({ b, c: createClient(API_URL, ANON_KEY, { accessToken: async () => token(b.p), auth: { persistSession: false } }) }));
  await Promise.all(people.map(async ({ b, c }, i) => {
    await pause(i * 20);
    const t = Date.now();
    await new Promise((done) => {
      const give = setTimeout(() => { failed.set(b.id, 'timeout'); done(); }, 20000);
      const on = (table_, filter, f) => ['postgres_changes', { event: table_ === 'ride_live_locations' ? '*' : 'INSERT', schema: 'public', table: table_, filter }, f];
      c.channel(`ride-booking-${b.id}`).on(...on('ride_messages', `booking_id=eq.${b.id}`, () => { got.set(b.id, (got.get(b.id) ?? 0) + 1); late.push(Date.now() - sent.get(b.id)); })).on(...on('ride_live_locations', `ride_id=eq.${b.ride_id}`, () => {})).on(...on('ride_notifications', `user_id=eq.${b.p}`, () => {}))
        .subscribe((s, e) => { if (s === 'SUBSCRIBED') { joined.push(Date.now() - t); failed.delete(b.id); clearTimeout(give); done(); } else if (s !== 'CLOSED') failed.set(b.id, e?.message ?? s); });
    });
  }));
  await pause(4000);
  for (let i = 0; i < n; i += 25) { // everybody gets one message, 25 at a time
    const part = people.slice(i, i + 25); part.forEach(({ b }) => sent.set(b.id, Date.now()));
    sql(`INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES ${part.map(({ b }) => `('${b.id}', '${b.p}', 'live load')`).join(',')}`);
    await pause(250);
  }
  await pause(5000);
  table.push({ members: n, connected: joined.length, 'connect p95 ms': at(joined, 0.95), 'got the message': got.size, 'twice': [...got.values()].filter((x) => x > 1).length, 'delay p50 ms': at(late, 0.5), 'delay p95 ms': at(late, 0.95), refused: [...new Set(failed.values())].join(' / ').slice(0, 90) });
  sql("DELETE FROM public.ride_messages WHERE body = 'live load'");
  await Promise.all(people.map(({ c }) => c.removeAllChannels())); people.forEach(({ c }) => c.realtime.disconnect());
  await pause(3000);
}
console.table(table);
process.exit(0);
