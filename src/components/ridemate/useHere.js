import { useCallback, useEffect, useState } from 'react';
import { reverseGeocodeLocation } from '../../services/locationService';

const TEXT = {
  1: 'Location permission denied. Please allow location access or search manually.',
  2: 'GPS position is currently unavailable. Try again or choose on map.',
  3: 'Location request timed out. Please retry or search manually.',
};
const position = (exact) => new Promise((resolve, reject) => { navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: exact, timeout: exact ? 8000 : 10000, maximumAge: 60000 }); });

// The address where the person is now: { location } or { error }. Asks for a rougher place when there is no exact one.
export async function locate() {
  if (!navigator?.geolocation) return { error: 'GPS is not supported in this browser.' };
  let pos;
  try { pos = await position(true).catch((e) => { if (e.code === 2 || e.code === 3) return position(false); throw e; }); } catch (e) { return { error: TEXT[e.code] ?? 'Unable to determine current location.' }; }
  const { location, error } = await reverseGeocodeLocation(pos.coords.latitude, pos.coords.longitude);
  return error || !location ? { error: error || TEXT[2] } : { location };
}

// The start of the next search, kept for this tab. It is looked up by itself only if the person has allowed it before.
const KEY = 'ridemate_here';
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
export default function useHere() {
  const [here, setPlace] = useState(read);
  const [state, setState] = useState({ busy: false, error: '' });
  const setHere = useCallback((p) => { setPlace(p); setState({ busy: false, error: '' }); try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage is blocked */ } }, []);
  const find = useCallback(async () => {
    setState({ busy: true, error: '' });
    const { location, error } = await locate();
    if (location) setHere(location); else setState({ busy: false, error });
  }, [setHere]);
  useEffect(() => {
    if (read()) return undefined;
    let live = true;
    navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (live && p.state === 'granted') find(); }).catch(() => {});
    return () => { live = false; };
  }, [find]);
  return { here, setHere, find, ...state };
}
