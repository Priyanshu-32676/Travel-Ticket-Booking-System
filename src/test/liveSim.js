// A small world in metres, for tests only: roads, a vehicle that drives on them, and a GPS that is as wrong as a real one.
import { metersBetween } from '../utils/rideTracking';
import { bearing } from '../utils/liveTrack';

const HOME = [16.5, 80.62], M = 111195;
export const T0 = new Date('2027-01-05T10:00:00Z').getTime();
export const place = ([x, y]) => [HOME[0] + y / M, HOME[1] + x / (M * Math.cos((HOME[0] * Math.PI) / 180))]; // x east, y north
export const road = (...xy) => xy.map(place);
export const routeOf = (line, more = {}) => {
  const distance = line.slice(1).reduce((n, p, i) => n + metersBetween(line[i], p), 0);
  return { version: 1, line, distance_meters: Math.round(distance), duration_seconds: Math.round(distance / 10), ...more };
};
export function dice(seed = 7) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// One reading a second. wrong: how far off the GPS is, in metres. more(i) changes a single reading or drops it (null).
export function drive(line, { speed = 11, wrong = 4, accuracy = 8, from = T0, seed = 7, heading = true, more } = {}) {
  const rand = dice(seed), out = [], noise = () => (rand() + rand() + rand() - 1.5) * wrong;
  let i = 0, part = 0, n = 0;
  while (i < line.length - 1) {
    const size = metersBetween(line[i], line[i + 1]), t = part / size;
    const truth = [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
    const reading = { lat: truth[0] + noise() / M, lon: truth[1] + noise() / M, accuracy, speed: heading ? speed : null, heading: heading ? bearing(line[i], line[i + 1]) : null, time: from + n * 1000, truth };
    const given = more ? more(n, reading) : reading;
    if (given) out.push(given);
    n += 1; part += speed;
    while (i < line.length - 1 && part >= metersBetween(line[i], line[i + 1])) { part -= metersBetween(line[i], line[i + 1]); i += 1; }
  }
  return out;
}
export function wait(at, seconds, { wrong = 6, accuracy = 10, from = T0, seed = 3, speed = 0 } = {}) {
  const rand = dice(seed);
  return Array.from({ length: seconds }, (_, n) => ({ lat: at[0] + (rand() - 0.5) * 2 * wrong / M, lon: at[1] + (rand() - 0.5) * 2 * wrong / M, accuracy, speed, heading: null, time: from + n * 1000, truth: at }));
}
