// What members of RideMate do, for the load tool k6 (https://k6.io, open source). load.mjs starts it; never point it at the live website.
// Every virtual member asks something, waits 2 to 8 seconds as a person does, and asks again.
import http from 'k6/http';
import { sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const { people, rides, spots, url, key, policy } = JSON.parse(open('/load/world.json'));
const kinds = ['counts', 'search', 'my_bookings', 'driver_bookings', 'notices', 'conversations', 'ride_details', 'nearby', 'popular', 'book'];
const took = Object.fromEntries(kinds.map((k) => [k, new Trend(`took_${k}`, true)]));
const failed = new Rate('server_failed'), refused = new Rate('rule_refused');
export const options = { vus: Number(__ENV.VUS), duration: __ENV.FOR, discardResponseBodies: false, summaryTrendStats: ['count', 'avg', 'med', 'p(95)', 'p(99)', 'max'], setupTimeout: '30s', gracefulStop: '15s' };

const pick = (l) => l[Math.floor(Math.random() * l.length)];
const uuid = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
function ask(kind, who, method, path, body) {
  const res = http.request(method, `${url}/rest/v1/${path}`, body ? JSON.stringify(body) : null, { headers: { apikey: key, Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' }, timeout: '15s', tags: { name: kind } });
  took[kind].add(res.timings.duration);
  failed.add(res.status === 0 || res.status >= 500);
  refused.add(res.status >= 400 && res.status < 500);
  if (res.status === 0 || res.status >= 400) console.warn(`${kind} ${res.status} ${String(res.body).slice(0, 110)}`);
}
const rpc = (kind, who, name, args) => ask(kind, who, 'POST', `rpc/${name}`, args || {});
// How often members ask each question, out of 100
const mix = [
  [25, (w) => rpc('counts', w, 'get_my_ride_counts')],
  [45, (w) => { const [a, b] = [pick(spots), pick(spots)]; rpc('search', w, 'get_matching_rides', { p_pickup_lat: a[0], p_pickup_lon: a[1], p_dest_lat: b[0], p_dest_lon: b[1], p_desired_departure_at: new Date(Date.now() + Math.random() * 300 * 3600e3).toISOString(), p_window_minutes: 720 }); }],
  [60, (w) => rpc('my_bookings', w, 'get_my_ride_bookings')],
  [70, (w) => rpc('driver_bookings', w, 'get_my_ride_bookings', { p_as: 'driver' })],
  [80, (w) => ask('notices', w, 'GET', 'ride_notifications?select=id,event_type,title,body,link,is_read,created_at&order=created_at.desc&limit=30')],
  [86, (w) => rpc('conversations', w, 'get_my_ride_conversations')],
  [91, (w) => rpc('ride_details', w, 'get_ride_details', { p_ride_id: pick(rides).id })],
  [96, (w) => rpc('nearby', w, 'get_nearby_rides', { p_lat: pick(spots)[0], p_lon: 80.62 })],
  [98, (w) => rpc('popular', w, 'get_popular_ride_routes')],
  [100, (w) => {
    const r = pick(rides);
    rpc('book', w, 'accept_ride_policies', { p_context: 'booking', p_version: policy.version, p_declarations: policy.declarations, p_subject_id: r.id });
    rpc('book', w, 'request_ride_booking', { p_ride_id: r.id, p_seats: 1, p_pickup_name: 'Load pickup', p_pickup_lat: r.a, p_pickup_lon: r.b, p_drop_name: 'Load drop', p_drop_lat: r.c, p_drop_lon: r.d, p_note: null, p_idempotency_key: uuid() });
  }],
];
export default function () {
  sleep(Math.random() * (__ITER === 0 ? 5 : 0)); // members do not all arrive in the same moment
  const n = Math.random() * 100;
  mix.find(([to]) => n < to)[1](people[(__VU * 7 + __ITER) % people.length]);
  sleep(2 + Math.random() * 6);
}
export function handleSummary(data) { return { stdout: JSON.stringify(data.metrics) }; }
