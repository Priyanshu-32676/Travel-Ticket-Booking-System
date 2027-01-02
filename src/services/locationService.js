import { supabase } from '../lib/supabase';

// Address search, address lookup and road routes. The browser asks our own Edge Function (ridemate_geo),
// which holds the Ola Maps key, the limits and the shared cache.
const CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 200;
const TIMEOUT_MS = 15000; // longer than the server's own limit

const MESSAGES = {
  RATE_LIMITED: 'Too many location requests. Please wait a minute and try again.',
  QUOTA_REACHED: 'Address search is very busy right now. Please try again later.',
  OUTSIDE_INDIA: 'RideMate works only inside India. Choose a place in India.',
  NO_ROUTE: 'No road route was found between these places.',
  INVALID_INPUT: 'Check the place you chose and try again.',
};
const OFFLINE = 'Could not reach the location service. Check your connection and try again.';
const FAILED = 'The location service is not available right now. Please try again.';

async function ask(body, signal, keep = true) {
  const key = JSON.stringify(body);
  const cached = keep ? CACHE.get(key) : null;
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return { data: cached.data, error: null };

  const base = import.meta.env.VITE_SUPABASE_URL;
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!base || !anon) return { data: null, error: 'Location search is not configured.' };
  // Members have their own, higher allowance. Visitors are limited by network.
  const session = await supabase?.auth?.getSession?.().catch(() => null);
  const token = session?.data?.session?.access_token;

  // A request can get lost on a weak connection. Do not wait for it for ever.
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, TIMEOUT_MS);
  let res;
  let data;
  try {
    res = await fetch(`${base}/functions/v1/ridemate_geo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anon, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: key,
      signal: ctrl.signal,
    });
    data = await res.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    return { data: null, error: res && !ctrl.signal.aborted ? FAILED : OFFLINE };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  if (!res.ok) return { data: null, error: MESSAGES[data?.error] ?? FAILED, wait: Number(data?.retry_after) || 0 };
  if (!keep) return { data, error: null };
  if (CACHE.size >= CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, { ts: Date.now(), data });
  return { data, error: null };
}

export async function autocompleteLocation(query, { signal } = {}) {
  const text = String(query ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (text.length < 3) return { results: [], error: null };
  const { data, error } = await ask({ op: 'autocomplete', text }, signal);
  return { results: data?.results ?? [], error };
}

export async function reverseGeocodeLocation(lat, lon, { signal } = {}) {
  const { data, error } = await ask({ op: 'reverse', point: [Number(lat), Number(lon)] }, signal);
  if (error) return { location: null, error };
  const first = data?.results?.[0];
  if (!first) return { location: null, error: 'No address was found here. Move the pin to a nearby road or building.' };
  // Answers are shared between nearby points, so keep the exact point that was chosen.
  return { location: { ...first, latitude: Number(lat), longitude: Number(lon) }, error: null };
}

export async function fetchRoadRoute(waypoints, { signal } = {}) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    return { route: null, error: 'At least two valid locations are required.' };
  }
  const { data, error } = await ask({ op: 'route', waypoints: waypoints.map((w) => [Number(w.latitude), Number(w.longitude)]) }, signal);
  return { route: data?.route ?? null, others: data?.others ?? [], error };
}

// A new road for a ride under way. The server starts it at the last place the driver shared. Passengers get the same one.
export async function askLiveRoute(rideId, reason) {
  const { data, error, wait } = await ask({ op: 'live_route', ride_id: rideId, reason }, undefined, false);
  return { route: data?.route ?? null, error, wait: (wait || 0) * 1000 };
}
