// The mathematics of live tracking: cleaning GPS readings, finding the vehicle on its route, and noticing that it left it.
// No browser, no network and no map in here, so every situation on the road can be tested.
import { metersBetween } from './rideTracking';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111195;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export const point = (p) => [p.lat, p.lon];
export const angleGap = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

export function bearing([lat1, lon1], [lat2, lon2]) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
const offset = (p, q) => [(q[0] - p[0]) * METERS_PER_DEGREE, (q[1] - p[1]) * METERS_PER_DEGREE * Math.cos(p[0] * RAD)]; // metres north and east
const moved = (p, [north, east]) => [p[0] + north / METERS_PER_DEGREE, p[1] + east / (METERS_PER_DEGREE * Math.cos(p[0] * RAD))];

// --------------------------------------------------------------- 1. cleaning what the phone says
export const GPS = {
  good: 50, // metres. Better than this moves the vehicle at once
  worst: 150, // worse than this is never used
  patience: 15000, // ms to wait for a good reading before a rough one is taken
  old: 15000, // ms
  topSpeed: 60, // metres a second, 216 km/h
};

// Gives { fix } for a reading that can be trusted, or { rejected } with the reason.
// fix: { lat, lon, accuracy, speed, heading, time, still }. speed and heading are null while they are not known.
export function createGpsFilter() {
  let s = null; // the last accepted state
  let odd = []; // readings that looked like a jump, in a row

  function jump(from, r) {
    const dt = Math.max(0.5, (r.time - from.time) / 1000);
    const possible = Math.min(GPS.topSpeed, (from.speed ?? 15) + 4 * dt) * dt + r.accuracy + from.accuracy + 20;
    return metersBetween(point(from), point(r)) > possible;
  }
  function start(r) {
    const moving = r.speed > 1 && r.heading != null;
    const v = moving ? [r.speed * Math.cos(r.heading * RAD), r.speed * Math.sin(r.heading * RAD)] : [0, 0];
    s = { at: point(r), v, p: [r.accuracy ** 2, 0, moving ? 4 : 100], raw: r, lastGood: r.accuracy <= GPS.good ? r.time : 0, heading: moving ? r.heading : null, anchor: null, leaving: 0 };
    return out(r, !moving && r.speed != null);
  }
  function out(r, still) {
    const speed = still ? 0 : r.speed ?? Math.hypot(...s.v);
    const [lat, lon] = still && s.anchor ? s.anchor : s.at;
    return { fix: { lat, lon, accuracy: r.accuracy, speed, heading: s.heading, time: r.time, still } };
  }

  return {
    push(reading, now = Date.now()) {
      const r = { ...reading, accuracy: Math.max(3, reading.accuracy ?? 999) };
      if (![r.lat, r.lon, r.time].every(Number.isFinite) || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180 || (r.lat === 0 && r.lon === 0)) return { rejected: 'invalid' };
      r.speed = Number.isFinite(r.speed) && r.speed >= 0 && r.speed <= 90 ? r.speed : null;
      r.heading = Number.isFinite(r.heading) && r.heading >= 0 && r.heading <= 360 ? r.heading % 360 : null;
      if (now - r.time > GPS.old || (s && r.time <= s.raw.time)) return { rejected: 'old' };
      if (r.accuracy > GPS.worst || (r.accuracy > GPS.good && s && r.time - s.lastGood < GPS.patience)) return { rejected: 'inaccurate' };
      if (!s) return start(r);

      if (jump({ ...s.raw, lat: s.at[0], lon: s.at[1] }, r)) {
        odd = odd.length && jump(odd.at(-1), r) ? [r] : [...odd, r];
        if (odd.length < 3) return { rejected: 'jump' };
        odd = []; // three in a row agree with each other: the place before was the wrong one
        return start(r);
      }
      odd = [];
      const dt = (r.time - s.raw.time) / 1000;
      if (dt > 20) return start(r); // after a tunnel the old speed says nothing

      // A Kalman filter with place and speed. Both axes have the same uncertainty, so one covariance is enough.
      let [a, b, c] = s.p;
      const q = 2.5 ** 2, here = moved(s.at, [s.v[0] * dt, s.v[1] * dt]);
      a += dt * (2 * b + dt * c) + (q * dt ** 4) / 4; b += dt * c + (q * dt ** 3) / 2; c += q * dt * dt;
      const miss = offset(here, point(r)), noise = a + r.accuracy ** 2, k = [a / noise, b / noise];
      s.at = moved(here, [k[0] * miss[0], k[0] * miss[1]]);
      s.v = [s.v[0] + k[1] * miss[0], s.v[1] + k[1] * miss[1]];
      c -= k[1] * b; b *= 1 - k[0]; a *= 1 - k[0];
      if (r.speed != null && (r.heading != null || r.speed < 0.5)) { // the phone measures speed better than places tell it
        const want = r.speed < 0.5 ? [0, 0] : [r.speed * Math.cos(r.heading * RAD), r.speed * Math.sin(r.heading * RAD)];
        const n = c + 2, g = [b / n, c / n], d = [want[0] - s.v[0], want[1] - s.v[1]];
        s.at = moved(s.at, [g[0] * d[0], g[0] * d[1]]);
        s.v = [s.v[0] + g[1] * d[0], s.v[1] + g[1] * d[1]];
        a -= g[0] * b; b *= 1 - g[1]; c *= 1 - g[1];
      }
      s.p = [a, b, c];
      s.raw = r;
      if (r.accuracy <= GPS.good) s.lastGood = r.time;

      // A vehicle that stands still does not wander around, whatever the phone says.
      const speed = r.speed ?? Math.hypot(...s.v);
      const room = Math.max(12, r.accuracy);
      if (s.anchor) {
        const away = metersBetween(s.anchor, s.at);
        s.leaving = speed > 1.5 || away > room * 1.5 ? s.leaving + 1 : 0;
        if (s.leaving >= 2 || speed > 4) { s.anchor = null; s.leaving = 0; }
      } else if (speed < 0.7) s.anchor = s.at;
      const still = Boolean(s.anchor);
      if (!still) {
        if (r.heading != null && (r.speed ?? 0) > 1.5) s.heading = r.heading;
        else if (Math.hypot(...s.v) > 2.5) s.heading = (Math.atan2(s.v[1], s.v[0]) / RAD + 360) % 360;
      }
      return out(r, still);
    },
    reset() { s = null; odd = []; },
  };
}

// How often a position is worth sending: often on the move, seldom while waiting.
export function dueToSend(last, fix) {
  if (!last) return true;
  const ms = fix.time - last.time;
  if (last.still !== fix.still) return ms >= 1000;
  if (fix.still) return ms >= 15000;
  if (ms < 2000) return false;
  const turned = fix.heading != null && last.heading != null && angleGap(fix.heading, last.heading) > 25;
  return turned || ms >= (fix.speed > 3 ? 3000 : 5000);
}

// A position that is older than the one on the screen is never shown.
// The server writes one after the other and gives each its time, so its time decides, also after the driver started anew with number 1.
export function isNewer(shown, next) {
  if (!shown || !next) return Boolean(next);
  const [a, b] = [Date.parse(shown.updated_at), Date.parse(next.updated_at)];
  return b > a || (b === a && next.seq > shown.seq);
}
// A stored position as the reading it came from.
export const fixOf = (p) => ({ lat: p.lat, lon: p.lon, accuracy: p.accuracy_meters ?? 30, speed: p.speed_mps ?? null, heading: p.heading ?? null, still: Boolean(p.still), time: Date.parse(p.recorded_at ?? p.updated_at) });

// --------------------------------------------------------------- 2. the vehicle on its route
// line: [[lat, lon], …]. distance and seconds are those of the map service.
export function prepareRoute({ line, distance_meters: distance, duration_seconds: seconds, steps = [], version = 0 } = {}) {
  if (!Array.isArray(line) || line.length < 2) return null;
  const sums = [0];
  for (let i = 1; i < line.length; i += 1) sums.push(sums[i - 1] + metersBetween(line[i - 1], line[i]));
  const length = sums.at(-1);
  return length > 0 ? { line, sums, length, distance: distance || length, seconds: seconds || length / 11, steps: steps ?? [], version } : null;
}

// The point of the route nearest to p, looked for between two distances along it.
export function project(route, p, from = 0, to = route.length) {
  let best = null;
  const k = Math.cos(p[0] * RAD);
  for (let i = 1; i < route.line.length; i += 1) {
    if (route.sums[i] < from || route.sums[i - 1] > to) continue;
    const [a, b] = [route.line[i - 1], route.line[i]];
    const [by, bx, py, px] = [b[0] - a[0], (b[1] - a[1]) * k, p[0] - a[0], (p[1] - a[1]) * k];
    const size = by * by + bx * bx;
    const t = size ? clamp((py * by + px * bx) / size, 0, 1) : 0;
    const gap = Math.hypot(py - t * by, px - t * bx) * METERS_PER_DEGREE;
    if (!best || gap < best.gap) best = { gap, t, i };
  }
  if (!best) return null;
  const { i, t, gap } = best, [a, b] = [route.line[i - 1], route.line[i]];
  return { gap, along: route.sums[i - 1] + t * (route.sums[i] - route.sums[i - 1]), at: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], bearing: bearing(a, b) };
}
export function pointAt(route, along) {
  const d = clamp(along, 0, route.length);
  let i = 1;
  while (i < route.sums.length - 1 && route.sums[i] < d) i += 1;
  const [a, b] = [route.line[i - 1], route.line[i]], size = route.sums[i] - route.sums[i - 1], t = size ? (d - route.sums[i - 1]) / size : 0;
  return { at: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], bearing: bearing(a, b) };
}
// The part of the route that is still to drive.
export function ahead(route, along) {
  const i = route.sums.findIndex((s) => s > along);
  return i < 0 ? [] : [pointAt(route, along).at, ...route.line.slice(i)];
}
// What is left up to a place on the route. The time is that of the map service for this part.
export function leftTo(route, along, until = route.length) {
  const share = Math.max(0, until - along) / route.length;
  return { meters: route.distance * share, seconds: route.seconds * share };
}
export function nextStep(route, along) {
  const i = route.steps.findIndex((s) => s.at > along + 5);
  return i < 0 ? null : { ...route.steps[i], meters: route.steps[i].at - along, then: route.steps[i + 1] ?? null };
}

// Follows one vehicle along one route. update() tells for every reading:
//   along: metres driven on the route, at/heading: where to draw the vehicle, snapped: it was put on the road,
//   off: '' | 'maybe' | 'road' (on another road) | 'back' (driving the other way)
// The real position is always kept. It is put on the road only when it is near enough for its accuracy and drives in the right direction.
export const OFF_ROUTE = { least: 35, readings: 3, ms: 5000, clear: 3 };
export function createRouteWatcher() {
  let route = null, along = null, doubt = [], last = null;
  return {
    use(next) { if (next?.version !== route?.version || next?.line !== route?.line) { route = next; along = null; doubt = []; last = null; } },
    update(fix) {
      const raw = { at: point(fix), heading: fix.heading, snapped: false, along, off: last?.off ?? '' };
      if (!route) return { ...raw, along: null, off: '' };
      const reach = Math.max(300, ((fix.time - (last?.time ?? fix.time)) / 1000) * 50 + 300);
      const limit = Math.max(OFF_ROUTE.least, fix.accuracy * 1.5 + 15);
      // A road that crosses itself: first look near the place where the vehicle was.
      let hit = along == null ? null : project(route, point(fix), along - 150, along + reach);
      if (!hit || hit.gap > limit) { const all = project(route, point(fix)); if (!hit || all.gap < hit.gap - limit / 2) hit = all; }
      const moving = !fix.still && fix.speed > 2.5 && fix.heading != null;
      const turned = moving ? angleGap(fix.heading, hit.bearing) : 0;
      const away = hit.gap > limit, back = !away && turned > 130 && hit.along < route.length - 30;
      const reliable = fix.accuracy <= GPS.good;
      if (!away && !back) { if (reliable) doubt = []; } else if (reliable && !fix.still) doubt.push({ time: fix.time, gap: hit.gap });
      const sure = doubt.length >= OFF_ROUTE.readings && fix.time - doubt[0].time >= OFF_ROUTE.ms;
      const far = doubt.length >= 2 && doubt.slice(-2).every((d) => d.gap > limit * OFF_ROUTE.clear);
      const off = (sure || far) && (away || back) ? (back ? 'back' : 'road') : doubt.length ? 'maybe' : '';
      // A little step back is the GPS and not the vehicle.
      const slip = along != null && hit.along < along && along - hit.along < Math.max(30, fix.accuracy) && turned < 90;
      if (!away) along = slip ? along : hit.along;
      const snapped = !off && hit.gap <= Math.max(15, Math.min(limit, fix.accuracy + 10)) && turned < 50;
      last = { time: fix.time, off };
      if (!snapped) return { ...raw, along: away ? null : along, off, gap: hit.gap };
      const on = pointAt(route, along);
      return { at: on.at, heading: on.bearing, snapped: true, along, off, gap: hit.gap };
    },
  };
}

// Waits longer after every failed try, and never asks the map service twice in a short time.
// Somebody who leaves every new route at once waits up to a minute for the next one.
export function createCooldown(least = 20000, most = 300000) {
  let next = 0, fails = 0, soon = 0, before = -Infinity;
  return {
    ready: (now = Date.now()) => now >= next,
    asked(now = Date.now()) { next = now + least; },
    done(now = Date.now()) { fails = 0; soon = now - before < 90000 ? Math.min(2, soon + 1) : 0; before = now; next = now + least * (1 + soon); },
    failed(now = Date.now(), wait = 0) { fails += 1; next = now + Math.min(most, Math.max(wait, least * 2 ** (fails - 1))); },
    failures: () => fails,
  };
}

// --------------------------------------------------------------- 3. drawing
// Between two real positions the vehicle glides, along the road if it was on the road both times. It never drives on by itself.
export function between(a, b, t, route) {
  const k = clamp(t, 0, 1);
  const turn = (((b.heading ?? a.heading ?? 0) - (a.heading ?? b.heading ?? 0) + 540) % 360) - 180;
  const heading = ((a.heading ?? b.heading ?? 0) + turn * k + 360) % 360;
  if (route && a.snapped && b.snapped && b.along >= a.along && b.along - a.along < 1500) { const on = pointAt(route, a.along + (b.along - a.along) * k); return { at: on.at, heading: k === 1 ? heading : on.bearing }; }
  return { at: [a.at[0] + (b.at[0] - a.at[0]) * k, a.at[1] + (b.at[1] - a.at[1]) * k], heading };
}

// 'live' | 'late' | 'lost', by the age of the position. A waiting driver sends every 15 seconds.
export function freshness(seconds) { return seconds <= 25 ? 'live' : seconds <= 90 ? 'late' : 'lost'; }
