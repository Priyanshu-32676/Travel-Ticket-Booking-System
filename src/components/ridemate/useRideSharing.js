import { useCallback, useEffect, useRef, useState } from 'react';
import { stopRideLocation, updateRideLocation } from '../../services/rideBookingService';
import { NO_CONNECTION } from '../../services/rideRpc';
import { keepSignedIn } from '../../utils/sessionActivity';

const EVERY_MS = 10000;
const QUIET_MS = 30000; // a phone that stands still may report nothing by itself

// Sends the driver's position while this page is open. problem: '' | 'denied' | 'signal' | 'offline' | a refusal from the server.
export default function useRideSharing(rideId, active) {
  const [sharing, setSharing] = useState(false);
  const [problem, setProblem] = useState('');
  const watch = useRef(null);
  const lock = useRef(null);
  const timer = useRef(null);

  const stop = useCallback(() => {
    if (watch.current == null) return;
    navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    clearInterval(timer.current);
    lock.current?.release?.().catch(() => {});
    lock.current = null;
    setSharing(false);
    if (rideId) stopRideLocation(rideId);
  }, [rideId]);

  // Never keep sharing after the ride ends or the page is closed.
  useEffect(() => stop, [stop]);
  useEffect(() => { if (!active) stop(); }, [active, stop]);

  function start() {
    if (!navigator.geolocation) { setProblem('This device does not support location sharing.'); return; }
    let last = 0, heard = 0;
    setProblem('');
    setSharing(true);
    // A phone that locks its screen stops sending. Keep it on where the browser allows that.
    navigator.wakeLock?.request('screen').then((l) => { if (watch.current == null) l.release(); else lock.current = l; }).catch(() => {});
    const send = async ({ coords }) => {
      heard = Date.now();
      if (watch.current == null || heard - last < EVERY_MS) return;
      last = Date.now();
      const { error } = await updateRideLocation(rideId, coords);
      if (!error) { setProblem(''); keepSignedIn(); }
      else if (error === NO_CONNECTION) { last = 0; setProblem('offline'); } // the next position tries again
      else { stop(); setProblem(error); }
    };
    const failed = (e) => {
      if (e.code === 1) { stop(); setProblem('denied'); } else setProblem('signal'); // weak signal: keep trying
    };
    const listen = () => { watch.current = navigator.geolocation.watchPosition(send, failed, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); };
    listen();
    // Asks the phone anew, so that a waiting driver stays live and a lost connection is caught up. The page never sends an old position again by itself.
    timer.current = setInterval(() => {
      if (!heard || Date.now() - heard < (last ? QUIET_MS : EVERY_MS)) return;
      heard = Date.now();
      navigator.geolocation.clearWatch(watch.current);
      listen();
    }, EVERY_MS / 2);
  }
  return { sharing, problem, start, stop };
}
export const SHARING_PROBLEM = {
  denied: 'Location is blocked for this site. Allow it in your browser settings, then share again.',
  signal: 'The GPS signal is weak. We keep trying.',
  offline: 'No connection. Your position is sent again when you are back online.',
};
