// The sixteen situations of a real journey, from the GPS of the driver's phone over the server to the passenger's screen.
// The server here follows the same rules as share_ride_position, begin_live_route and ridemate_geo. Those have tests of their own.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { net, supabase, askLiveRoute } = vi.hoisted(() => {
  const net = { up: true, rows: {}, lines: new Set(), routesUp: true, asked: [], calls: 0 };
  const supabase = {
    channel: () => { const me = { takes: [], on: (_e, f, take) => { me.takes.push([f.table, take]); return me; }, subscribe: (say) => { me.say = say; net.lines.add(me); if (!net.deaf) queueMicrotask(() => say('SUBSCRIBED')); return me; } }; return me; },
    removeChannel: (c) => net.lines.delete(c),
    rpc: vi.fn(),
  };
  return { net, supabase, askLiveRoute: vi.fn() };
});
vi.mock('../lib/supabase', () => ({ supabase }));
vi.mock('../services/locationService', () => ({ askLiveRoute }));
import useLiveTrack from '../components/ridemate/useLiveTrack';
import { liveSharing, resumeSharing, startSharing, stopSharing } from '../services/liveSharing';
import { metersBetween } from '../utils/rideTracking';
import { project, prepareRoute } from '../utils/liveTrack';
import { T0, drive, place, road, routeOf, wait } from './liveSim';

const RIDE = 'r1', END = [2000, 1000];
const tell = (table, type, row) => { for (const l of net.lines) for (const [t, take] of l.takes) if (t === table) take(type === 'DELETE' ? { eventType: type, old: { ride_id: RIDE } } : { eventType: type, new: { ...row } }); };
const iso = (t) => new Date(t).toISOString();
function server(name, a) {
  net.calls += 1;
  const now = Date.now(), old = net.rows.position;
  if (name === 'get_ride_track') return { now: iso(now), position: old ?? null, route: net.rows.route ?? null, trail: net.rows.points.map((p) => p.slice(0, 2)) };
  if (name === 'stop_ride_location') { net.rows = { points: [] }; tell('ride_live_locations', 'DELETE'); return {}; }
  if (name !== 'share_ride_position') return {};
  if (net.over) throw new Error('INVALID_STATUS: Location sharing is only available around an active ride');
  const f = a.p_fix;
  for (const [lat, lon, age] of a.p_trail) { const key = Math.floor((now - age) / 1000); if (!net.rows.points.some((p) => p[2] === key)) net.rows.points.push([lat, lon, key]); }
  net.rows.points.sort((x, y) => x[2] - y[2]);
  if (old && f.seq <= old.seq) return { accepted: false, why: 'old', seq: old.seq };
  if (f.age_ms > 30000) return { accepted: false, why: 'late', seq: old?.seq ?? 0 };
  if (old && now - Date.parse(old.updated_at) < 900) return { accepted: false, why: 'soon', seq: old.seq };
  net.rows.position = { ride_id: RIDE, lat: f.lat, lon: f.lon, accuracy_meters: f.accuracy, speed_mps: f.speed, heading: f.heading, still: f.still, seq: f.seq, recorded_at: iso(now - f.age_ms), updated_at: iso(now) };
  tell('ride_live_locations', 'UPDATE', net.rows.position);
  return { accepted: true, seq: f.seq, route_version: net.rows.route?.version ?? null };
}
// The map service: from the shared place first straight on to the next street of the grid, and then to the destination.
function newRoad() {
  const p = net.rows.position;
  const line = net.next ?? road([0, 0], [2000, 0], END);
  const hit = project(prepareRoute(routeOf(line)), [p.lat, p.lon]);
  const rest = line.slice(line.findIndex((_, i) => i > 0 && project(prepareRoute(routeOf(line)), line[i]).along > hit.along));
  return [hit.at, ...rest];
}
let phone;
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  sessionStorage.clear();
  Object.assign(net, { up: true, rows: { points: [] }, routesUp: true, asked: [], calls: 0, next: null, over: false, deaf: false }); net.lines.clear();
  supabase.rpc.mockImplementation(async (name, a) => {
    await new Promise((r) => { setTimeout(r, 120); });
    if (!net.up) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
    try { return { data: server(name, a), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
  });
  askLiveRoute.mockImplementation(async (ride, reason) => {
    net.asked.push([reason, Date.now()]);
    await new Promise((r) => { setTimeout(r, 400); });
    if (!net.up || !net.routesUp) return { route: null, error: 'The location service is not available right now.', wait: 0 };
    net.rows.route = { ride_id: RIDE, ...routeOf(newRoad(), { version: (net.rows.route?.version ?? 0) + 1, reason }) };
    tell('ride_live_routes', 'UPDATE', net.rows.route);
    return { route: net.rows.route, error: null, wait: 0 };
  });
  phone = { ok: null };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: (ok) => { phone.ok = ok; return 1; }, clearWatch: () => { phone.ok = null; } } });
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } });
});
afterEach(() => { cleanup(); stopSharing(); vi.useRealTimers(); delete navigator.geolocation; delete navigator.permissions; });

// Plays readings second by second. look(row, second) sees the truth and both screens.
async function play(readings, screens = [], look = () => {}) {
  for (const r of readings) {
    await act(async () => {
      if (r.time > Date.now()) await vi.advanceTimersByTimeAsync(r.time - Date.now());
      phone.ok?.({ coords: { latitude: r.lat, longitude: r.lon, accuracy: r.accuracy, speed: r.speed, heading: r.heading }, timestamp: r.time });
      await vi.advanceTimersByTimeAsync(600);
    });
    look({ truth: r.truth, driver: liveSharing.get(), seen: screens.map((s) => s.result.current), t: Date.now() });
  }
}
// The passenger's screen without the driver's own readings: the sharing of this window belongs to another ride.
const screen = () => renderHook(() => { const own = liveSharing.get(); const real = own.sharing; if (real) liveSharing.get().sharing = false; const r = useLiveTrack(RIDE); if (real) liveSharing.get().sharing = true; return r; });
const begin = async () => { await act(async () => { startSharing(RIDE); await vi.advanceTimersByTimeAsync(300); }); };
const error = (r) => metersBetween(r.seen[0].view.at, r.truth);
const after = (readings) => readings.at(-1).time + 1000;
const PLAN = road([0, 0], [2000, 0], END);

describe('the passenger sees what the driver really does', () => {
  it('1, 14: on the planned road, with the same road and the same place for every passenger, to the end', async () => {
    const [a, b] = [screen(), screen()]; await begin();
    const rows = []; await play(drive(PLAN, { from: T0 + 1000 }), [a, b], (r) => rows.push(r));
    const later = rows.slice(8);
    for (const r of later) { expect(r.seen[0].state).toBe('live'); expect(r.seen[0].off).toBe(false); expect(r.seen[0].view).toEqual(r.seen[1].view); }
    expect(Math.max(...later.map(error))).toBeLessThan(55); // 11 m a second, sent every 3 seconds
    expect(net.asked.map(([why]) => why)).toEqual(['start']); // one question to the map service for the whole ride
    const left = later.map((r) => r.seen[0].to(...place(END))?.meters);
    expect(left[0]).toBeGreaterThan(2800); expect(left.at(-1)).toBeLessThan(60);
  });
  it('2: another road is noticed, a new road comes from the real place, and everybody gets it', async () => {
    const a = screen(); await begin();
    net.next = PLAN;
    const way = drive(road([0, 0], [1000, 0], [1000, 1000], END), { from: T0 + 1000 }), rows = [];
    const turn = way.findIndex((r) => r.truth[0] > place([0, 4])[0]);
    await play(way.slice(0, turn), [a]); net.next = road([1000, 0], [1000, 1000], END);
    await play(way.slice(turn), [a], (r) => rows.push(r));
    // The driver's phone notices it first, so the passengers get the new road before they would notice it themselves.
    const fresh = rows.findIndex((r) => r.seen[0].route.version === 2);
    expect(fresh).toBeGreaterThan(0); expect(fresh).toBeLessThan(14); // seconds after the turn
    expect(net.asked.map(([why]) => why)).toEqual(['start', 'deviation']);
    expect(rows[fresh].seen[0].route.version).toBe(rows[fresh].driver.route.version);
    expect(metersBetween(rows[fresh].seen[0].route.line[0], rows[fresh].truth)).toBeLessThan(60); // it starts where the vehicle is
    for (const r of rows.slice(fresh + 1)) { expect(r.seen[0].off).toBe(false); expect(error(r)).toBeLessThan(55); }
    expect(a.result.current.trail.length).toBeGreaterThan(50); // the driven road stays
  });
  it('3, 4, 5: a missed turn, and turning back, each give one new road and no storm of questions', async () => {
    const a = screen(); await begin();
    const way = drive(road([0, 0], [2000, 0], [2600, 0]), { from: T0 + 1000 });
    await play(way, [a]);
    net.next = road([2600, 0], [2000, 0], END);
    const back = drive(net.next, { from: after(way) }), rows = [];
    await play(back, [a], (r) => rows.push(r));
    expect(rows.at(-1).seen[0].off).toBe(false);
    expect(error(rows.at(-1))).toBeLessThan(55);
    expect(net.asked.length).toBeLessThanOrEqual(5);
    const gaps = net.asked.slice(1).map(([, t], i) => t - net.asked[i][1]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(20000);
  });
  it('6: a stop is shown as a stop, stays live, and is sent seldom', async () => {
    const a = screen(); await begin();
    const way = drive(road([0, 0], [800, 0]), { from: T0 + 1000 }); await play(way, [a]);
    const before = supabase.rpc.mock.calls.length, places = new Set(), states = new Set();
    await play(wait(place([800, 0]), 180, { from: after(way), wrong: 12, accuracy: 14 }), [a], (r) => { places.add(r.seen[0].view.at.join()); states.add(r.seen[0].state); });
    expect(supabase.rpc.mock.calls.length - before).toBeLessThan(18);
    expect([...states]).toEqual(['live']);
    expect(places.size).toBeLessThan(6);
    expect(net.asked.length).toBe(1);
  });
  it('7: on a parallel road the vehicle is shown there, and a new road is fetched', async () => {
    const a = screen(); await begin();
    await play(drive(road([0, 0], [300, 0]), { from: T0 + 1000 }), [a]);
    net.next = road([0, 70], [2000, 70], END);
    const rows = []; await play(drive(road([300, 70], [1500, 70]), { from: T0 + 40000 }), [a], (r) => rows.push(r));
    expect(rows.at(-1).seen[0].route.version).toBeGreaterThan(1);
    expect(rows.at(-1).seen[0].off).toBe(false);
    expect(error(rows.at(-1))).toBeLessThan(45);
  });
  it('8: wild readings move nobody, and the phone says that the signal is weak', async () => {
    const a = screen(); await begin();
    const rows = []; await play(drive(PLAN, { from: T0 + 1000, more: (i, r) => (i > 60 && i < 100 ? { ...r, lat: r.lat + 0.004, accuracy: 300 } : r) }), [a], (r) => rows.push(r));
    expect(rows[90].driver.problem).toBe('signal');
    expect(rows[95].seen[0].state).not.toBe('live'); // it gets old, and that is said
    expect(rows.at(-1).driver.problem).toBe('');
    expect(net.asked.length).toBe(1);
    for (const r of rows.slice(5)) expect(Math.abs(r.seen[0].view.at[0] - place([0, 0])[0])).toBeLessThan(0.0095);
  });
});

describe('when the connection or the page goes away', () => {
  it('9, 10: cut for 40 seconds: the last place gets old, then the real one comes, and the road between is complete', async () => {
    const a = screen(); await begin();
    const way = drive(road([0, 0], [1900, 0]), { from: T0 + 1000 }), rows = [];
    await play(way, [a], (r) => { rows.push(r); net.up = !(rows.length > 50 && rows.length < 90); });
    expect(rows[85].driver.problem).toBe('offline');
    expect(rows[85].seen[0].seconds).toBeGreaterThan(25); expect(rows[85].seen[0].state).toBe('late');
    expect(rows[85].driver.fix).toBeTruthy(); // the driver still sees the own place
    const back = rows.slice(95); for (const r of back) { expect(r.seen[0].state).toBe('live'); expect(error(r)).toBeLessThan(55); expect(r.driver.problem).toBe(''); }
    const track = net.rows.points; // no hole and nothing twice
    for (let i = 1; i < track.length; i += 1) expect(metersBetween(track[i - 1], track[i])).toBeLessThan(45);
    expect(new Set(track.map((p) => p[2])).size).toBe(track.length);
  });
  it('11: a passenger who loads the page again sees place, road and the driven way at once', async () => {
    await begin(); await play(drive(road([0, 0], [900, 0]), { from: T0 + 1000 }));
    const a = screen(); await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    const now = a.result.current;
    expect([now.loaded, now.state, now.route.version]).toEqual([true, 'live', 1]);
    expect(now.trail.length).toBeGreaterThan(30);
    expect(metersBetween(now.view.at, place([900, 0]))).toBeLessThan(60);
    // Distance and time too: they must not wait for the next position, which takes 15 seconds while the vehicle stands.
    expect(now.to(...place(END))?.meters).toBeGreaterThan(1800);
  });
  it('11: after the driver loads the page again, sharing goes on with higher numbers', async () => {
    await begin(); const way = drive(road([0, 0], [500, 0]), { from: T0 + 1000 }); await play(way);
    const seq = net.rows.position.seq, kept = net.rows;
    sessionStorage.setItem('keep', sessionStorage.getItem('ridemate_sharing'));
    stopSharing(); await act(async () => { await vi.advanceTimersByTimeAsync(300); }); // a closed page tells the server nothing: put back what it had
    net.rows = kept; sessionStorage.setItem('ridemate_sharing', sessionStorage.getItem('keep'));
    await act(async () => { await resumeSharing(); await vi.advanceTimersByTimeAsync(400); });
    expect(liveSharing.get().sharing).toBe(true);
    await play(drive(road([500, 0], [700, 0]), { from: Date.now() + 1000 }));
    expect(net.rows.position.seq).toBeGreaterThan(seq);
  });
  it('12: the app in the background sends nothing. Passengers see an old place, and the driver is told how long it was', async () => {
    const a = screen(); await begin(); const way = drive(road([0, 0], [500, 0]), { from: T0 + 1000 }); await play(way, [a]);
    const see = vi.spyOn(document, 'visibilityState', 'get');
    see.mockReturnValue('hidden'); phone.ok = null;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(95000); });
    expect(a.result.current.state).toBe('lost');
    const last = a.result.current.view.at;
    expect(metersBetween(last, place([500, 0]))).toBeLessThan(45); // the last real place, not one that was made up
    see.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(100); });
    expect(liveSharing.get().gap).toBeGreaterThan(90);
    await play(drive(road([1500, 0], [1700, 0]), { from: Date.now() + 1000 }), [a]);
    expect(a.result.current.state).toBe('live');
    expect(metersBetween(a.result.current.view.at, place([1700, 0]))).toBeLessThan(60);
    see.mockRestore();
  });
  it('13: the ride is over: nothing is sent any more and the map forgets the place', async () => {
    const a = screen(); await begin(); const way = drive(road([0, 0], [500, 0]), { from: T0 + 1000 }); await play(way, [a]);
    net.over = true; net.rows = { points: [] }; await act(async () => { tell('ride_live_locations', 'DELETE'); });
    expect([a.result.current.state, a.result.current.fix, a.result.current.trail.length]).toEqual(['none', null, 0]);
    await play(drive(road([500, 0], [600, 0]), { from: after(way) }), [a]);
    expect(liveSharing.get()).toMatchObject({ sharing: false, rideId: null });
    const calls = net.calls; await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(net.calls).toBe(calls); expect(net.rows.position).toBeUndefined(); expect(phone.ok).toBe(null);
  });
  it('9: without the live line the place is asked for by hand, and the page says that it is not connected', async () => {
    net.deaf = true; const a = screen(); await begin();
    const rows = []; await play(drive(road([0, 0], [900, 0]), { from: T0 + 1000 }), [a], (r) => rows.push(r));
    expect(rows.at(-1).seen[0].connected).toBe(false);
    expect(new Set(rows.map((r) => r.seen[0].view?.at.join())).size).toBeGreaterThan(4);
    expect(error(rows.at(-1))).toBeLessThan(220); // as old as the last question
  });
  it('15: news that arrive in the wrong order never move the vehicle back', async () => {
    const a = screen(); await begin(); await play(drive(road([0, 0], [500, 0]), { from: T0 + 1000 }), [a]);
    const place1 = a.result.current.view.at, now = net.rows.position;
    act(() => tell('ride_live_locations', 'UPDATE', { ...now, lon: 80.62, seq: now.seq - 2, updated_at: iso(Date.parse(now.updated_at) - 6000) }));
    act(() => tell('ride_live_locations', 'UPDATE', now));
    expect(a.result.current.view.at).toEqual(place1);
  });
  it('16: no answer from the map service: real place, a clear warning, and fewer and fewer questions', async () => {
    const a = screen(); await begin(); const way = drive(road([0, 0], [1000, 0], [1000, 3000]), { from: T0 + 1000 }), rows = [];
    await play(way, [a], (r) => { rows.push(r); if (rows.length === 60) net.routesUp = false; });
    const end = rows.at(-1);
    expect([end.seen[0].off, end.driver.road, end.seen[0].route.version]).toEqual([true, 'failed', 1]); // the last known road stays, marked as old
    expect(error(end)).toBeLessThan(55); expect(end.seen[0].to(...place(END))).toBe(null);
    const times = net.asked.slice(1).map(([, t]) => t), gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(times.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < gaps.length; i += 1) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]);
  });
});
