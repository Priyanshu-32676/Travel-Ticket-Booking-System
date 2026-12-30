const CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getApiKey() {
  if (import.meta.env.PROD) return 'server';
  return String(import.meta.env.VITE_GEOAPIFY_API_KEY ?? '').trim();
}

export function normalizeGeoapifyFeature(feature) {
  const p = feature?.properties ?? {};
  const coords = feature?.geometry?.coordinates ?? [];
  const lon = typeof p.lon === 'number' ? p.lon : Number(coords[0]);
  const lat = typeof p.lat === 'number' ? p.lat : Number(coords[1]);
  return {
    displayName: p.name || p.address_line1 || p.formatted || '',
    formattedAddress: p.formatted || [p.address_line1, p.address_line2].filter(Boolean).join(', '),
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
    city: p.city || p.town || p.village || null,
    district: p.county || p.state_district || null,
    state: p.state || null,
    postcode: p.postcode || null,
    countryCode: p.country_code || 'in',
    placeId: p.place_id || null,
    source: 'geoapify',
  };
}

export async function autocompleteLocation(query, { signal } = {}) {
  const clean = String(query ?? '').trim();
  if (clean.length < 3) return { results: [], error: null };

  const apiKey = getApiKey();
  if (!apiKey) return { results: [], error: 'Location search is not configured (missing API key).' };

  const cacheKey = `ac:${clean.toLowerCase()}`;
  const cached = CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { results: cached.results, error: null };
  }

  const url = `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(clean)}&filter=countrycode:in&limit=8&apiKey=${encodeURIComponent(apiKey)}`;
  const res = await requestLocation(url, { action: 'autocomplete', text: clean }, signal);
  if (res.status === 429) return { results: [], error: 'Too many location requests. Please wait a moment.' };
  if (!res.ok) return { results: [], error: 'Unable to fetch location suggestions.' };

  const data = await res.json();
  const seen = new Set();
  const results = [];
  for (const f of data?.features ?? []) {
    const norm = normalizeGeoapifyFeature(f);
    const key = norm.placeId || norm.formattedAddress;
    if (!key || seen.has(key) || norm.latitude === null || norm.longitude === null) continue;
    seen.add(key);
    results.push(norm);
  }
  CACHE.set(cacheKey, { ts: Date.now(), results });
  return { results, error: null };
}

export async function reverseGeocodeLocation(lat, lon, { signal } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) return { location: null, error: 'Reverse geocoding is not configured.' };

  const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&apiKey=${encodeURIComponent(apiKey)}`;
  const res = await requestLocation(url, { action: 'reverse', points: [lat, lon] }, signal);
  if (res.status === 429) return { location: null, error: 'Rate limit reached. Please try again.' };
  if (!res.ok) return { location: null, error: 'Unable to resolve address for this location.' };

  const data = await res.json();
  const first = data?.features?.[0];
  if (!first) return { location: null, error: 'No address found for these coordinates.' };
  return { location: normalizeGeoapifyFeature(first), error: null };
}

export async function fetchRoadRoute(waypoints, { signal } = {}) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    return { route: null, error: 'At least two valid locations are required.' };
  }
  const apiKey = getApiKey();
  if (!apiKey) return { route: null, error: 'Routing is not configured.' };

  const wpParam = waypoints.map((w) => `${w.latitude},${w.longitude}`).join('|');
  const url = `https://api.geoapify.com/v1/routing?waypoints=${encodeURIComponent(wpParam)}&mode=drive&apiKey=${encodeURIComponent(apiKey)}`;
  const res = await requestLocation(url, { action: 'route', points: waypoints.map(w => [w.latitude, w.longitude]) }, signal);
  if (res.status === 429) return { route: null, error: 'Routing rate limit reached.' };
  if (!res.ok) return { route: null, error: 'Road route unavailable.' };

  const data = await res.json();
  const feat = data?.features?.[0];
  if (!feat) return { route: null, error: 'No road route found.' };

  const props = feat.properties ?? {};
  const rawCoords = feat.geometry?.type === 'MultiLineString'
    ? feat.geometry.coordinates.flat()
    : (feat.geometry?.coordinates ?? []);
  const latLngs = rawCoords.map(([lon, lat]) => [lat, lon]);

  return {
    route: {
      distanceMeters: props.distance ?? 0,
      durationSeconds: props.time ?? 0,
      coordinates: latLngs,
    },
    error: null,
  };
}

async function requestLocation(devUrl, payload, signal) {
  if (import.meta.env.DEV) return fetch(devUrl, { signal });
  return fetch('/.netlify/functions/ride-location', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal,
  });
}
