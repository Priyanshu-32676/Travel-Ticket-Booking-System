import { kmBetween, type Point } from './geo.ts';
import type { Road } from './olaMaps.ts';

// Rules for the route of a ride under way. Pure, so that they can be tested without a network.
const metres = (a: Point, b: Point) => kmBetween(a, b) * 1000;
export const turn = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
export function bearing([lat1, lon1]: Point, [lat2, lon2]: Point) {
  const rad = Math.PI / 180, y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// Only these three fields. The place of the driver is never taken from the request.
export function parseLiveRequest(body: unknown) {
  const b = body as Record<string, unknown>;
  if (!b || Object.keys(b).sort().join() !== 'op,reason,ride_id' || !['start', 'deviation', 'stops'].includes(b.reason as string)
    || typeof b.ride_id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.ride_id)) throw new Error('INVALID_INPUT');
  return { ride: b.ride_id, reason: b.reason as string };
}

// From the vehicle over the stops that are left. Stops that are as good as reached, or that lie on each other, are left out.
// Ola takes few places between: when there are more, the last ones before the destination wait for the next calculation.
export function livePoints(from: Point, stops: Point[], most = 8): Point[] {
  const out: Point[] = [from];
  stops.forEach((s, i) => { if (metres(out[out.length - 1], s) > (i === stops.length - 1 ? 15 : 40)) out.push(s); });
  return out.length > most ? [...out.slice(0, most - 1), out[out.length - 1]] : out;
}

// How far a road lies from the planned one, on average. planned is GeoJSON: longitude first.
function apart(road: Point[], planned: number[][]) {
  // 40 places at equal distances: a straight road has corners only at its ends.
  const sums = [0];
  for (let i = 1; i < road.length; i++) sums.push(sums[i - 1] + metres(road[i - 1], road[i]));
  let sum = 0, i = 1;
  for (let n = 0; n < 40; n++) {
    const d = (sums[sums.length - 1] * n) / 39;
    while (i < road.length - 1 && sums[i] < d) i++;
    const part = (d - sums[i - 1]) / (sums[i] - sums[i - 1] || 1), p: Point = [road[i - 1][0] + (road[i][0] - road[i - 1][0]) * part, road[i - 1][1] + (road[i][1] - road[i - 1][1]) * part];
    let best = Infinity;
    for (let k = 1; k < planned.length; k++) {
      const a: Point = [planned[k - 1][1], planned[k - 1][0]], b: Point = [planned[k][1], planned[k][0]];
      const c = Math.cos(p[0] * Math.PI / 180), by = b[0] - a[0], bx = (b[1] - a[1]) * c, py = p[0] - a[0], px = (p[1] - a[1]) * c;
      const size = by * by + bx * bx, t = size ? Math.max(0, Math.min(1, (py * by + px * bx) / size)) : 0;
      best = Math.min(best, Math.hypot(py - t * by, px - t * bx) * 111195);
    }
    sum += best;
  }
  return sum / 40;
}
// The direction in which a road leaves, over its first 40 metres.
function leaves(road: Point[]) {
  let i = 1;
  while (i < road.length - 1 && metres(road[0], road[i]) < 40) i++;
  return bearing(road[0], road[i]);
}

// The first road is the one the map service suggests. Another one is taken when the vehicle already drives that way,
// or, at the start, when the driver planned it. A road that takes half as long again is no choice.
export function chooseRoad(roads: Road[], { heading, planned }: { heading?: number | null; planned?: number[][] | null }): Road {
  const fair = roads.filter((r) => r.durationSeconds <= roads[0].durationSeconds * 1.5);
  const onward = heading == null ? fair : fair.filter((r) => turn(leaves(r.coordinates), heading) < 100);
  const list = onward.length ? onward : fair;
  if (!planned || planned.length < 2 || list.length < 2) return list[0];
  const far = list.map((r) => apart(r.coordinates, planned));
  const best = far.indexOf(Math.min(...far));
  return far[best] + 30 < far[0] ? list[best] : list[0];
}

export type Step = { at: number; text: string; turn: string | null };
// What the driver has to do next, with its distance along the line. Only what the map service really says; without it there are no steps.
// deno-lint-ignore no-explicit-any
export function stepsOf(route: any, line: Point[]): Step[] {
  const sums = [0];
  for (let i = 1; i < line.length; i++) sums.push(sums[i - 1] + metres(line[i - 1], line[i]));
  const out: Step[] = [];
  let from = 0;
  // deno-lint-ignore no-explicit-any
  for (const s of (Array.isArray(route?.legs) ? route.legs : []).flatMap((l: any) => (Array.isArray(l?.steps) ? l.steps : []))) {
    const text = typeof s?.instructions === 'string' ? s.instructions.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    const lat = s?.start_location?.lat, lng = s?.start_location?.lng;
    if (!text || typeof lat !== 'number' || typeof lng !== 'number') continue;
    let best = -1, gap = 60; // a place that is not on the line is no step of it
    for (let i = from; i < line.length; i++) { const d = metres(line[i], [lat, lng]); if (d < gap) { gap = d; best = i; } else if (best >= 0 && sums[i] - sums[best] > 400) break; }
    if (best < 0) continue;
    from = best;
    out.push({ at: Math.round(sums[best]), text, turn: typeof s.maneuver === 'string' && /^[a-z -]{2,40}$/.test(s.maneuver) ? s.maneuver : null });
    if (out.length >= 400) break;
  }
  return out;
}

export function liveUrl(points: Point[], key: string) {
  const url = new URL('https://api.olamaps.io/routing/v1/directions');
  const at = (p: Point) => p.map((n) => n.toFixed(6)).join(',');
  url.searchParams.set('origin', at(points[0]));
  url.searchParams.set('destination', at(points[points.length - 1]));
  if (points.length > 2) url.searchParams.set('waypoints', points.slice(1, -1).map(at).join('|'));
  for (const [k, v] of Object.entries({ alternatives: 'true', steps: 'true', overview: 'full', language: 'en' })) url.searchParams.set(k, v);
  url.searchParams.set('api_key', key);
  return url;
}

// The answer of the map service as it is stored for the ride.
// deno-lint-ignore no-explicit-any
export function liveAnswer(data: any, read: (r: unknown) => Road | null, want: { heading?: number | null; planned?: number[][] | null }) {
  const raw: unknown[] = Array.isArray(data?.routes) ? data.routes.slice(0, 4) : [];
  const pairs = raw.map((r) => ({ raw: r, road: read(r) })).filter((p): p is { raw: unknown; road: Road } => Boolean(p.road));
  if (!pairs.length) return null;
  const road = chooseRoad(pairs.map((p) => p.road), want);
  const line = road.coordinates.map(([a, b]): Point => [Number(a.toFixed(5)), Number(b.toFixed(5))]);
  return { line, steps: stepsOf(pairs.find((p) => p.road === road)!.raw, line), distance_meters: road.distanceMeters, duration_seconds: road.durationSeconds };
}
