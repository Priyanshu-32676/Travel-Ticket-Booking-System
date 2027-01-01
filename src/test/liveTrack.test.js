import { describe, expect, it } from 'vitest';
import { metersBetween } from '../utils/rideTracking';
import { ahead, angleGap, between, createCooldown, createGpsFilter, createRouteWatcher, dueToSend, freshness, isNewer, leftTo, nextStep, pointAt, prepareRoute, project } from '../utils/liveTrack';
import { T0, drive, place, road, routeOf, wait } from './liveSim';

// East for 2 km, then north for 1 km.
const PLAN = road([0, 0], [1000, 0], [2000, 0], [2000, 1000]);
const clean = (readings) => { const f = createGpsFilter(); return readings.map((r) => ({ ...f.push(r, r.time), truth: r.truth })); };
const follow = (readings, route = routeOf(PLAN)) => {
  const watcher = createRouteWatcher(); watcher.use(prepareRoute(route));
  return clean(readings).filter((r) => r.fix).map((r) => ({ ...watcher.update(r.fix), fix: r.fix, truth: r.truth }));
};
const firstOff = (rows) => rows.findIndex((r) => r.off === 'road' || r.off === 'back');
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

describe('1 to 7: what the driver does', () => {
  it('follows the planned road: never a false alarm, and what is left goes down to nothing', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const rows = follow(drive(PLAN, { seed, wrong: 9, accuracy: 12 }));
      expect(firstOff(rows)).toBe(-1);
      for (let i = 1; i < rows.length; i += 1) expect(rows[i].along).toBeGreaterThanOrEqual(rows[i - 1].along); // the marker never drives backwards
      expect(rows.at(-1).along).toBeGreaterThan(2950);
      expect(mean(rows.map((r) => metersBetween(r.at, r.truth)))).toBeLessThan(8);
    }
  });
  it('takes another road: noticed within seconds, and the vehicle is drawn where it is', () => {
    const rows = follow(drive(road([0, 0], [1000, 0], [1000, 900]))), n = firstOff(rows);
    const turned = rows.findIndex((r) => r.truth[0] > place([0, 3])[0]);
    expect(rows[n].off).toBe('road');
    expect(n - turned).toBeLessThanOrEqual(12);
    for (const r of rows.slice(n)) { expect(r.snapped).toBe(false); expect(metersBetween(r.at, r.truth)).toBeLessThan(15); expect(r.along).toBe(null); }
  });
  it('misses a turn: noticed soon after the crossing', () => {
    const rows = follow(drive(road([0, 0], [2000, 0], [3000, 0])));
    const n = firstOff(rows);
    expect(rows[n].off).toBe('road');
    expect(metersBetween(rows[n].truth, place([2000, 0]))).toBeLessThan(160);
  });
  it('turns round: known as driving back, although the road is the same', () => {
    const rows = follow(drive(road([0, 0], [1200, 0], [300, 0])));
    const n = firstOff(rows);
    expect(rows[n].off).toBe('back');
    expect(metersBetween(rows[n].truth, place([1200, 0]))).toBeLessThan(120);
    expect(angleGap(rows.at(-1).heading, 270)).toBeLessThan(20); // the marker points where it drives
  });
  it('follows the new road after the route is replaced', () => {
    const detour = road([1000, 300], [1000, 1000], [2000, 1000]);
    const watcher = createRouteWatcher(); watcher.use(prepareRoute(routeOf(PLAN)));
    const [away, after] = [clean(drive(road([0, 0], [1000, 0], [1000, 300]))), drive(detour, { from: T0 + 400000 })];
    let last; for (const r of away) last = watcher.update(r.fix);
    expect(last.off).toBe('road');
    watcher.use(prepareRoute(routeOf(detour, { version: 2 })));
    const rows = clean(after).map((r) => watcher.update(r.fix));
    expect(rows.every((r) => r.off === '')).toBe(true);
    expect(rows.at(-1).along).toBeGreaterThan(1650);
  });
  it('stops: the marker stands still and the direction stays', () => {
    const stop = place([700, 0]);
    const rows = follow([...drive(road([0, 0], [700, 0])), ...wait(stop, 120, { from: T0 + 65000, wrong: 14, accuracy: 15 })]);
    const resting = rows.slice(-90);
    expect(new Set(resting.map((r) => r.at.join())).size).toBe(1);
    expect(resting.every((r) => r.fix.still && r.fix.speed === 0 && r.off === '')).toBe(true);
    expect(angleGap(resting.at(-1).heading, 90)).toBeLessThan(15);
  });
  it('drives on a road beside the planned one: shown there and not pulled onto the plan', () => {
    const rows = follow(drive(road([0, 60], [1900, 60]), { wrong: 5, accuracy: 7 }));
    expect(firstOff(rows)).toBeGreaterThan(0);
    for (const r of rows) { expect(r.snapped).toBe(false); expect(metersBetween(r.at, r.truth)).toBeLessThan(15); }
    // 25 metres beside it, too near to be sure: no alarm, but not drawn on the plan either.
    const near = follow(drive(road([0, 27], [1900, 27]), { wrong: 3, accuracy: 5 }));
    expect(near.filter((r) => r.snapped).length).toBeLessThan(near.length * 0.1);
  });
});

describe('8 to 10: weak signal and weak connection', () => {
  it('a reading that is far off does not move the vehicle, and a rough one does not change the route', () => {
    const wild = drive(PLAN, { more: (i, r) => (i % 9 === 5 ? { ...r, lat: r.lat + 0.01, accuracy: 20 } : r) });
    const out = clean(wild);
    expect(out.filter((r) => r.rejected === 'jump').length).toBe(wild.filter((_, i) => i % 9 === 5).length);
    for (const r of out) if (r.fix) expect(metersBetween([r.fix.lat, r.fix.lon], r.truth)).toBeLessThan(20);
    const rough = drive(PLAN, { more: (i, r) => (i > 40 && i < 90 ? { ...r, lat: r.lat + 0.0012, accuracy: 120 } : r) }); // 130 m beside the road
    expect(firstOff(follow(rough))).toBe(-1);
    expect(clean(rough).filter((r) => r.rejected === 'inaccurate').length).toBeGreaterThan(10);
  });
  it('uses a rough reading when nothing better comes, and says how rough it is', () => {
    const out = clean(drive(PLAN, { accuracy: 90, wrong: 20 }));
    expect(out.every((r) => r.fix?.accuracy === 90)).toBe(true);
    expect(clean(drive(PLAN, { accuracy: 400 })).every((r) => r.rejected === 'inaccurate')).toBe(true);
  });
  it('comes out of a tunnel: the next good readings count at once', () => {
    const rows = clean(drive(PLAN, { more: (i, r) => (i > 50 && i < 110 ? null : r) })).filter((r) => r.fix);
    for (const r of rows) expect(metersBetween([r.fix.lat, r.fix.lon], r.truth)).toBeLessThan(25);
  });
  it('believes three readings that agree, when the place before was the wrong one', () => {
    const f = createGpsFilter(), good = drive(PLAN).slice(0, 6);
    f.push({ lat: 16.9, lon: 80.9, accuracy: 10, time: T0 - 1000 }, T0);
    const out = good.map((r) => f.push(r, r.time));
    expect(out.map((r) => r.rejected ?? 'used')).toEqual(['jump', 'jump', 'used', 'used', 'used', 'used']);
  });
  it('works on a phone that gives neither speed nor direction', () => {
    const rows = clean(drive(PLAN, { heading: false })).slice(12);
    expect(mean(rows.map((r) => Math.abs(r.fix.speed - 11)))).toBeLessThan(2.5);
    expect(angleGap(rows[60].fix.heading, 90)).toBeLessThan(25);
  });
  it('refuses readings that are no place, or not new', () => {
    const f = createGpsFilter(), at = { lat: 16.5, lon: 80.6, accuracy: 9 };
    for (const bad of [{ lat: NaN }, { lat: 0, lon: 0 }, { lat: 95 }, { lon: 200 }]) expect(f.push({ ...at, time: T0, ...bad }, T0)).toEqual({ rejected: 'invalid' });
    expect(f.push({ ...at, time: T0 - 60000 }, T0)).toEqual({ rejected: 'old' });
    expect(f.push({ ...at, time: T0 }, T0).fix).toBeTruthy();
    expect(f.push({ ...at, time: T0 - 1000 }, T0)).toEqual({ rejected: 'old' });
  });
});

describe('sending and receiving', () => {
  it('sends every 3 seconds on the move, every 15 while waiting, and at once after a turn', () => {
    const count = (readings) => { let last = null, n = 0; for (const r of clean(readings)) if (r.fix && dueToSend(last, r.fix)) { last = r.fix; n += 1; } return n; };
    const moving = drive(road([0, 0], [3300, 0])); // 300 seconds
    expect(count(moving)).toBeGreaterThan(95); expect(count(moving)).toBeLessThan(105);
    expect(count(wait(place([0, 0]), 300))).toBeLessThan(25);
    const fix = { time: T0, heading: 90, speed: 9, still: false };
    expect(dueToSend(fix, { ...fix, time: T0 + 2000 })).toBe(false);
    expect(dueToSend(fix, { ...fix, time: T0 + 2000, heading: 130 })).toBe(true);
    expect(dueToSend(fix, { ...fix, time: T0 + 1000, still: true })).toBe(true);
  });
  it('15: never shows a position that is older than the one on the screen', () => {
    const order = [1, 2, 5, 3, 4, 6].map((seq) => ({ seq, updated_at: new Date(T0).toISOString() }));
    let shown = null; const seen = [];
    for (const p of order) if (isNewer(shown, p)) { shown = p; seen.push(p.seq); }
    expect(seen).toEqual([1, 2, 5, 6]);
    expect(isNewer(shown, { ...shown })).toBe(false);
    expect(isNewer(null, null)).toBe(false);
    expect(isNewer(shown, { seq: 1, updated_at: new Date(T0 + 1000).toISOString() })).toBe(true); // stopped, and shared again from the beginning
  });
  it('says how fresh a position is', () => { expect([3, 25, 26, 90, 91].map(freshness)).toEqual(['live', 'live', 'late', 'late', 'lost']); });
  it('16: waits longer after every failed route, and a minute is never filled with questions', () => {
    const c = createCooldown(); expect(c.ready(T0)).toBe(true);
    c.asked(T0); expect(c.ready(T0 + 19000)).toBe(false);
    const waits = []; let t = T0;
    for (let i = 0; i < 6; i += 1) { c.failed(t); const at = t; while (!c.ready(t)) t += 1000; waits.push((t - at) / 1000); }
    expect(waits).toEqual([20, 40, 80, 160, 300, 300]);
    c.done(t); expect([c.failures(), c.ready(t + 20000)]).toEqual([0, true]);
    c.done(t + 20000); c.done(t + 60000); expect([c.ready(t + 119000), c.ready(t + 120000)]).toEqual([false, true]); // leaves every new route at once
  });
});

describe('the numbers on the screen', () => {
  const route = prepareRoute(routeOf(PLAN, { distance_meters: 3300, duration_seconds: 330, steps: [{ at: 2000, text: 'Turn left' }, { at: 3000, text: 'Arrive' }] }));
  it('gives distance and time left, also up to a place on the way', () => {
    expect(Math.round(leftTo(route, 1500).meters)).toBe(1650); expect(Math.round(leftTo(route, 1500).seconds)).toBe(165);
    const gate = project(route, place([2000, 400]));
    expect(Math.round(gate.along)).toBe(2400); expect(Math.round(leftTo(route, 1500, gate.along).meters)).toBe(990);
    expect(leftTo(route, 2600, gate.along).meters).toBe(0);
    expect(nextStep(route, 1500)).toMatchObject({ text: 'Turn left', then: { text: 'Arrive' } });
    expect(ahead(route, 1500).length).toBe(3);
    expect(prepareRoute({ line: [] })).toBe(null); expect(prepareRoute({})).toBe(null);
  });
  it('glides between two real places, round the corner and never past the newer one', () => {
    const at = (along) => ({ ...pointAt(route, along), heading: pointAt(route, along).bearing, along, snapped: true });
    const a = at(1900), b = at(2100);
    expect(metersBetween(between(a, b, 0.5, route).at, place([2000, 0]))).toBeLessThan(1);
    expect(metersBetween(between(a, b, 9, route).at, b.at)).toBeLessThan(1);
    const free = between({ at: [16, 80], heading: 350 }, { at: [16.001, 80], heading: 10 }, 0.5);
    expect([free.at[0].toFixed(6), angleGap(free.heading, 0)]).toEqual(['16.000500', 0]);
  });
  it('a route that crosses itself keeps the vehicle on the part it drives', () => {
    const loop = road([0, 0], [1000, 0], [1000, 500], [500, 500], [500, -500]);
    const rows = follow(drive(loop), routeOf(loop));
    expect(firstOff(rows)).toBe(-1);
    for (let i = 1; i < rows.length; i += 1) expect(rows[i].along - rows[i - 1].along).toBeLessThan(60);
  });
});
