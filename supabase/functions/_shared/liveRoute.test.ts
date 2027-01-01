import { chooseRoad, liveAnswer, livePoints, liveUrl, parseLiveRequest, stepsOf } from './liveRoute.ts';
import { road } from './olaMaps.ts';
import type { Point } from './geo.ts';

const equal = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} is not ${JSON.stringify(b)}`); };
const fails = (f: () => unknown) => { try { f(); } catch { return; } throw new Error('This should have failed'); };
export function encode(points: Point[]) {
  let out = '', last = [0, 0];
  for (const p of points) {
    const now = p.map((n) => Math.round(n * 1e5));
    for (const k of [0, 1]) { let v = now[k] - last[k]; v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); }
    last = now;
  }
  return out;
}
const A: Point = [16.5, 80.6], east: Point[] = [A, [16.5, 80.61], [16.5, 80.64]], north: Point[] = [A, [16.51, 80.6], [16.51, 80.64], [16.5, 80.64]];
const answer = (line: Point[], duration: number, steps: unknown[] = []) => ({ overview_polyline: encode(line), legs: [{ distance: 4000, duration, steps }] });

Deno.test('takes the ride and the reason only, never a position', () => {
  const ride = '11111111-1111-4111-8111-111111111111';
  equal(parseLiveRequest({ op: 'live_route', ride_id: ride, reason: 'deviation' }), { ride, reason: 'deviation' });
  for (const bad of [{ op: 'live_route', ride_id: ride }, { op: 'live_route', ride_id: 'x', reason: 'start' }, { op: 'live_route', ride_id: ride, reason: 'x' }, { op: 'live_route', ride_id: ride, reason: 'start', from: [1, 1] }]) fails(() => parseLiveRequest(bad));
});
Deno.test('leads over the stops that are left and leaves out those that are reached', () => {
  equal(livePoints(A, [[16.5001, 80.6], [16.5, 80.62], [16.5, 80.62], [16.5, 80.64]]), [A, [16.5, 80.62], [16.5, 80.64]]);
  equal(livePoints(A, [[16.50001, 80.6]]), [A]); // there already
  const many = livePoints(A, Array.from({ length: 14 }, (_, i): Point => [16.5, 80.61 + i / 100]));
  equal([many.length, many[many.length - 1][1].toFixed(2)], [8, '80.74']);
  const url = liveUrl([A, [16.5, 80.62], [16.5, 80.64]], 'KEY');
  equal([url.host, url.searchParams.get('origin'), url.searchParams.get('waypoints')], ['api.olamaps.io', '16.500000,80.600000', '16.500000,80.620000']);
});
Deno.test('takes the road the vehicle already drives on, and at the start the one the driver planned', () => {
  const roads = [answer(east, 300), answer(north, 360)].map((r) => road(r)!);
  equal(chooseRoad(roads, {}), roads[0]);
  equal(chooseRoad(roads, { heading: 0 }), roads[0]); // east is a normal turn for somebody who drives north
  equal(chooseRoad(roads, { heading: 300 }), roads[1]); // but nobody should be sent back
  equal(chooseRoad(roads, { planned: north.map(([a, b]) => [b, a]) }), roads[1]);
  equal(chooseRoad(roads, { planned: east.map(([a, b]) => [b, a]) }), roads[0]);
  equal(chooseRoad([roads[0], { ...roads[1], durationSeconds: 900 }], { heading: 300 }), roads[0]); // a long way round is no choice
});
Deno.test('keeps the steps the map service gives, at their place on the line, and invents none', () => {
  const step = (lat: number, lng: number, instructions: unknown, maneuver: unknown = 'turn-right') => ({ start_location: { lat, lng }, instructions, maneuver });
  const raw = answer(north, 360, [step(16.5, 80.6, 'Head <b>north</b>', 'depart'), step(16.51, 80.6, 'Turn right'), step(17, 81, 'Somewhere else'), step(16.51, 80.64, '', ''), step(16.51, 80.64, 'Turn right', { bad: 1 })]);
  const got = liveAnswer({ routes: [raw] }, road, {})!;
  equal(got.steps.map((s) => [s.text, s.turn]), [['Head north', 'depart'], ['Turn right', 'turn-right'], ['Turn right', null]]);
  if (got.steps[1].at < 1050 || got.steps[1].at > 1170 || got.steps[2].at < 5000) throw new Error(JSON.stringify(got.steps));
  equal(stepsOf({ legs: [{}] }, north), []);
  equal([got.distance_meters, got.duration_seconds, got.line.length], [4000, 360, 4]);
  for (const bad of [null, {}, { routes: [] }, { routes: [{ legs: [] }] }]) equal(liveAnswer(bad, road, {}), null);
});
