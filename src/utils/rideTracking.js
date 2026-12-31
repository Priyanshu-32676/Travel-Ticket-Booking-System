export const STALE_AFTER_SECONDS = 60;

export function metersBetween([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(a));
}

// What is left of the road route after the point nearest to the vehicle. The time uses the route's own average speed,
// so it knows nothing about traffic. Null when the vehicle is more than 1 km away from the route.
export function remainingOnRoute(position, route) {
  const line = route?.routeGeometry;
  if (!position || !line?.length || !route.distanceMeters) return null;
  const here = [position.lat, position.lon];
  let nearest = 0; let gap = Infinity;
  line.forEach((p, i) => { const d = metersBetween(here, p); if (d < gap) { gap = d; nearest = i; } });
  if (gap > 1000) return null;
  let left = gap;
  for (let i = nearest; i < line.length - 1; i += 1) left += metersBetween(line[i], line[i + 1]);
  const meters = Math.min(left, route.distanceMeters);
  return { meters, seconds: (route.durationSeconds * meters) / route.distanceMeters };
}

export function positionAge(position, now = Date.now()) {
  if (!position) return null;
  const seconds = Math.max(0, Math.round((now - new Date(position.updated_at).getTime()) / 1000));
  return { seconds, live: seconds <= STALE_AFTER_SECONDS };
}
