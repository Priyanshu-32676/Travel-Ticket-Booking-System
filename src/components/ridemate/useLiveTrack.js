import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRideTrack, subscribeToRideTrack } from '../../services/rideBookingService';
import { takeRoute, useLiveSharing } from '../../services/liveSharing';
import { createRouteWatcher, fixOf, freshness, isNewer, leftTo, prepareRoute, project } from '../../utils/liveTrack';
import { metersBetween } from '../../utils/rideTracking';

const POLL_MS = 15000; // only while the live line is cut
const EMPTY = { position: null, view: null, route: null, trail: [] };
const far = (trail, at) => !trail.length || metersBetween(trail.at(-1), at) >= 12;

// Everything a map of a running ride shows. The driver's own phone uses its own readings at once;
// passengers use what the server has confirmed. Nothing is ever continued or guessed when no position comes.
export default function useLiveTrack(rideId, enabled = true) {
  const own = useLiveSharing();
  const mine = own.sharing && own.rideId === rideId;
  const [s, setS] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const shown = useRef(null); // the newest position, outside of React, so that two at once keep their order
  const watcher = useRef(null);
  const road = useRef(null); // the newest route, for the same reason
  const [clock, setClock] = useState(0); // server time minus the time of this phone

  const clear = useCallback(() => { shown.current = null; road.current = null; setS(EMPTY); }, []);
  const takePosition = useCallback((row) => {
    if (!row) { clear(); return; }
    if (!isNewer(shown.current, row)) return;
    shown.current = row;
    const view = watcher.current.update(fixOf(row)), at = [row.lat, row.lon];
    setNow(Date.now());
    setS((v) => ({ ...v, position: row, view, trail: !row.still && far(v.trail, at) ? [...v.trail, at] : v.trail }));
  }, [clear]);
  const takeLine = useCallback((row) => {
    takeRoute(row);
    if (!row?.line || (road.current && row.version <= road.current.version)) return;
    const route = prepareRoute(row);
    if (!route) return;
    // The vehicle is put on the new road here and not inside setS: React may run that later, and then
    // a position that came together with the road was still read without it, and distance and time were missing.
    road.current = route;
    watcher.current.use(route);
    const view = shown.current ? watcher.current.update(fixOf(shown.current)) : null;
    setS((v) => ({ ...v, route: { ...route, reason: row.reason }, view }));
  }, []);
  const load = useCallback(async () => {
    const { data, error: e } = await getRideTrack(rideId);
    setLoaded(true); setError(e ?? '');
    if (e || !watcher.current) return;
    if (!data) { clear(); return; } // the ride is over, or this person is not on it
    setClock(Date.parse(data.now) - Date.now());
    takeLine(data.route);
    if (!data.position) takePosition(null);
    else { takePosition(data.position); setS((v) => ({ ...v, trail: data.trail.length ? data.trail : v.trail })); }
  }, [rideId, clear, takeLine, takePosition]);

  useEffect(() => {
    if (!enabled || !rideId) return undefined;
    watcher.current = createRouteWatcher(); clear(); setLoaded(false);
    let joined = false, asking = null, poll = setInterval(load, POLL_MS);
    const slow = setTimeout(() => { if (!joined) setConnected(false); }, 10000);
    const state = (on) => { joined = on; setConnected(on); clearInterval(poll); if (on) load(); else poll = setInterval(load, POLL_MS); };
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const lost = () => state(false);
    const back = () => { clearTimeout(asking); asking = setTimeout(() => state(true), 1500); };
    load();
    const stop = subscribeToRideTrack(rideId, { onPosition: takePosition, onRoute: (row) => { if (row?.line) takeLine(row); else if (row?.version) load(); }, onState: (on) => { if (on !== joined) state(on); } });
    document.addEventListener('visibilitychange', again);
    window.addEventListener('offline', lost); window.addEventListener('online', back);
    return () => { stop(); clearInterval(poll); clearTimeout(asking); clearTimeout(slow); document.removeEventListener('visibilitychange', again); window.removeEventListener('offline', lost); window.removeEventListener('online', back); watcher.current = null; };
  }, [rideId, enabled, load, clear, takeLine, takePosition]);
  useEffect(() => { if (!enabled) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [enabled]);

  const fix = mine ? own.fix : s.position ? fixOf(s.position) : null;
  const view = mine ? own.view : s.view;
  const route = mine && own.route ? own.route : s.route;
  const seconds = fix ? Math.max(0, Math.round((now + (mine ? 0 : clock) - fix.time) / 1000)) : null;
  return useMemo(() => {
    const along = view?.along ?? null;
    return {
      now, loaded, error, connected, mine, fix, view, route, trail: s.trail, seconds,
      state: seconds == null ? 'none' : freshness(seconds),
      weak: Boolean(fix && fix.accuracy > 50),
      // Another road than the one that is drawn: the numbers of the old road are not shown any more.
      off: view?.off === 'road' || view?.off === 'back',
      failed: mine && own.road === 'failed',
      // Distance and time along the road to a place, or null while nothing honest can be said.
      to(lat, lon) {
        if (!route || along == null || view?.off || lat == null) return null;
        const place = project(route, [lat, lon], along);
        return place && place.gap < 400 ? { ...leftTo(route, along, place.along), along: place.along } : null;
      },
    };
  }, [now, loaded, error, connected, mine, fix?.time, view, route, s.trail, seconds, own.road]);
}
