import { useSyncExternalStore } from 'react';
import { getRideTrack, shareRidePosition, stopRideLocation } from './rideBookingService';
import { askLiveRoute } from './locationService';
import { NO_CONNECTION } from './rideRpc';
import { createCooldown, createGpsFilter, createRouteWatcher, dueToSend, prepareRoute } from '../utils/liveTrack';
import { metersBetween } from '../utils/rideTracking';
import { keepSignedIn } from '../utils/sessionActivity';

// The driver's position, for the whole of RideMate: it goes on while the driver reads the chat or looks at another page.
// A browser gives no position when the app is closed or the phone is locked. That gap is shown and never filled with a guess.
// problem: '' | 'denied' | 'signal' | 'offline' | a refusal from the server. road: '' | 'asking' | 'failed', for the new route.
const KEY = 'ridemate_sharing';
const OFF = { rideId: null, bookingId: null, sharing: false, problem: '', fix: null, view: null, route: null, road: '', gap: 0 };
const LOOK_MS = 5000, QUIET_MS = 15000;
let state = OFF, run = null;
const listeners = new Set();
const set = (more) => { state = { ...state, ...more }; listeners.forEach((f) => f()); };
const remember = (rideId, bookingId) => { try { if (rideId) sessionStorage.setItem(KEY, [rideId, bookingId].filter(Boolean).join(' ')); else sessionStorage.removeItem(KEY); } catch { /* private window */ } };

export const liveSharing = { get: () => state, subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); } };
export const useLiveSharing = () => useSyncExternalStore(liveSharing.subscribe, liveSharing.get, liveSharing.get);

export function takeRoute(row) { // a route that came from the server, here or for another device of the driver
  if (!run || !row?.line || (state.route && row.version <= state.route.version)) return;
  const route = prepareRoute(row);
  if (!route) return;
  run.watcher.use(route);
  set({ route, road: '', view: run.fix ? run.watcher.update(run.fix) : null });
}

// The phone's own clock may be wrong, and the GPS has one of its own. The quickest reading shows how far they are apart.
function timeOf(me, stamp) {
  const now = Date.now();
  if (!Number.isFinite(stamp)) return now;
  me.lag = Math.min(me.lag, now - stamp);
  return Math.min(now, stamp + me.lag);
}

async function send(me, fix) {
  me.busy = true;
  me.seq += 1;
  const trail = me.trail.slice(0, 300), now = Date.now();
  const { data, error, ended } = await shareRidePosition(me.rideId, {
    lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy, speed: fix.speed, heading: fix.heading, still: fix.still, seq: me.seq, age_ms: Math.max(0, now - fix.time),
  }, trail.map((p) => [p.lat, p.lon, now - p.time]));
  me.busy = false;
  if (run !== me) return;
  if (error) {
    me.sent = null; me.notBefore = Date.now() + 2500; // the next reading tries again, and the places between are kept
    if (ended) { stopSharing(); set({ problem: error }); } else set({ problem: error === NO_CONNECTION ? 'offline' : state.problem });
    return;
  }
  me.trail = me.trail.slice(trail.length);
  if (data?.accepted === false) { me.seq = Math.max(me.seq, Number(data.seq) || 0); if (data.why !== 'soon') me.sent = null; return; }
  me.live = true;
  keepSignedIn();
  if (['offline', 'signal'].includes(state.problem)) set({ problem: '' });
  if (data?.route_version > (state.route?.version ?? 0)) me.load(); // another window of the driver has a newer one
  if (!state.route) road(me, 'start');
}

async function road(me, reason) {
  if (me.asking || !me.live || !me.wait.ready() || navigator.onLine === false) return;
  me.asking = true; me.wait.asked();
  set({ road: 'asking' });
  const { route, error, wait } = await askLiveRoute(me.rideId, reason).catch(() => ({ error: 'failed' }));
  me.asking = false;
  if (run !== me) return;
  if (error || !route) { me.wait.failed(Date.now(), wait); set({ road: 'failed' }); return; }
  me.wait.done(); me.stops = false;
  takeRoute(route);
  set({ road: '' });
}

function take(me, { coords, timestamp }) {
  me.heard = Date.now();
  const reading = { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, speed: coords.speed, heading: coords.heading, time: timeOf(me, timestamp) };
  const { fix, rejected } = me.filter.push(reading, me.heard);
  if (!fix) {
    if (rejected === 'inaccurate' && me.heard - me.good > 20000 && !state.problem) set({ problem: 'signal' });
    return;
  }
  me.good = me.heard; me.fix = fix;
  const last = me.trail.at(-1) ?? me.lastPoint;
  if (!fix.still && (!last || metersBetween([last.lat, last.lon], [fix.lat, fix.lon]) >= 12)) { me.lastPoint = { lat: fix.lat, lon: fix.lon, time: fix.time }; me.trail.push(me.lastPoint); if (me.trail.length > 1500) me.trail = me.trail.filter((_, i) => i % 2); }
  const view = me.watcher.update(fix);
  set({ fix, view, problem: state.problem === 'signal' ? '' : state.problem });
  if (!me.busy && Date.now() >= me.notBefore && dueToSend(me.sent, fix)) { me.sent = fix; send(me, fix); }
  if (view.off === 'road' || view.off === 'back') road(me, 'deviation');
  else if (me.stops) road(me, 'stops');
  else if (!state.route) road(me, 'start');
  else if (state.road === 'failed') set({ road: '' }); // back on the road that is shown
}

export function startSharing(rideId, bookingId = null) {
  if (!navigator.geolocation) { set({ problem: 'This device does not support location sharing.' }); return; }
  if (run?.rideId === rideId) return;
  if (run) stopSharing();
  const now = Date.now();
  const me = { rideId, filter: createGpsFilter(), watcher: createRouteWatcher(), wait: createCooldown(), trail: [], seq: 0, lag: Infinity, heard: 0, good: now, notBefore: 0, sent: null, busy: false, live: false };
  run = me;
  state = { ...OFF, rideId, bookingId, sharing: true }; set({});
  remember(rideId, bookingId);
  me.load = async () => {
    const { data } = await getRideTrack(rideId);
    if (run !== me || !data) return;
    me.seq = Math.max(me.seq, Number(data.position?.seq) || 0);
    takeRoute(data.route);
  };
  const failed = (e) => { if (run !== me) return; if (e.code === 1) { stopSharing(); set({ problem: 'denied' }); } else if (!state.problem) set({ problem: 'signal' }); };
  const listen = () => { me.watch = navigator.geolocation.watchPosition((p) => { if (run === me) take(me, p); }, failed, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 }); };
  me.again = () => { me.heard = Date.now(); navigator.geolocation.clearWatch(me.watch); listen(); };
  // A phone that locks its screen stops sending. Keep it on where the browser allows that.
  me.awake = () => navigator.wakeLock?.request('screen').then((l) => { if (run === me) { me.lock?.release?.().catch(() => {}); me.lock = l; } else l.release(); }).catch(() => {});
  me.seen = () => {
    if (document.visibilityState === 'hidden') { me.hidden = Date.now(); return; }
    if (!me.hidden) return;
    const away = Math.round((Date.now() - me.hidden) / 1000); me.hidden = 0;
    me.awake();
    if (me.heard) me.again();
    if (away > 30) { set({ gap: away }); setTimeout(() => { if (run === me) set({ gap: 0 }); }, 20000); }
  };
  me.online = () => { me.notBefore = 0; me.sent = null; if (me.heard) me.again(); };
  document.addEventListener('visibilitychange', me.seen);
  window.addEventListener('online', me.online);
  me.awake(); me.load(); listen();
  // Asks a phone that lies still anew, so that a waiting driver stays live. The page never sends an old position again by itself.
  me.timer = setInterval(() => { if (me.heard && Date.now() - me.heard >= QUIET_MS) me.again(); }, LOOK_MS);
}

export function stopSharing() {
  const me = run;
  if (!me) return;
  run = null;
  navigator.geolocation?.clearWatch(me.watch);
  clearInterval(me.timer);
  document.removeEventListener('visibilitychange', me.seen);
  window.removeEventListener('online', me.online);
  me.lock?.release?.().catch(() => {});
  remember(null);
  state = OFF; set({});
  stopRideLocation(me.rideId);
}

// A passenger was added or is not coming: the road has to lead over the right places.
export function stopsChanged(rideId) { if (run?.rideId === rideId) run.stops = true; }

// After the page was loaded again, sharing goes on, but only if the driver had started it here and the phone still allows it.
export async function resumeSharing() {
  let rideId = null, bookingId = null;
  try { [rideId, bookingId] = (sessionStorage.getItem(KEY) ?? '').split(' '); } catch { /* private window */ }
  if (!rideId || run) return;
  const allowed = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
  if (allowed?.state === 'granted' && !run) startSharing(rideId, bookingId); else if (!run) remember(null);
}

// Sharing ends when the person leaves RideMate. Returns the clean-up of the layout.
let leaving = null;
export function keepSharing() {
  clearTimeout(leaving);
  resumeSharing();
  return () => { leaving = setTimeout(stopSharing, 0); };
}
