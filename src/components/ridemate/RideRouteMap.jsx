import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import RideMap, { hasPoint } from './RideMap';
import { fetchRoadRoute } from '../../services/locationService';
import { formatDuration, formatKm } from '../../utils/rideFormat';

const EMPTY = { distanceMeters: null, durationSeconds: null, routeGeometry: null, routeError: '' };

// Shows the road route between the chosen places, and tells the page its distance and time.
export default function RideRouteMap({ pickup, destination, stops = [], onRouteStateChange, vehiclePosition = null, vehicleType, className, summary = true }) {
  const [route, setRoute] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const points = [pickup, ...stops, destination].filter(hasPoint);
  const key = points.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join('|');
  const ready = hasPoint(pickup) && hasPoint(destination);

  useEffect(() => {
    const tell = (state) => onRouteStateChange?.({ ...EMPTY, routeKey: key, ...state });
    setRoute(null);
    setError('');
    if (!ready) { tell({ routeStatus: 'idle', routeKey: '' }); return undefined; }
    const ctrl = new AbortController();
    const fail = (message) => { setError(message); tell({ routeStatus: 'error', routeError: message }); };
    tell({ routeStatus: 'loading' });
    fetchRoadRoute(points, { signal: ctrl.signal }).then(({ route: r, error: err }) => {
      if (ctrl.signal.aborted) return;
      if (!r) { fail(err || 'The road route could not be found.'); return; }
      setRoute(r);
      tell({ routeStatus: 'success', distanceMeters: r.distanceMeters ?? 0, durationSeconds: r.durationSeconds ?? 0, routeGeometry: r.coordinates ?? [] });
    }).catch((e) => { if (e?.name !== 'AbortError') fail('The road route could not be found.'); });
    return () => ctrl.abort();
  }, [key, ready, tick]);

  if (!ready) return null;
  const footer = summary || error ? (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-2 text-sm">
      {route ? <p className="text-slate-700"><strong className="text-ink">{formatKm(route.distanceMeters)}</strong> by road, about <strong className="text-ink">{formatDuration(route.durationSeconds)}</strong></p>
        : error ? <p role="alert" className="text-rose-700">{error}</p> : <p role="status" className="text-slate-600">Finding the road route…</p>}
      {error ? <button type="button" onClick={() => setTick((t) => t + 1)} className="inline-flex min-h-[40px] items-center gap-1.5 font-semibold text-ink"><RotateCw className="h-4 w-4" aria-hidden="true" />Try again</button> : null}
    </div>
  ) : null;
  return (
    <RideMap label={`Route from ${pickup.displayName || 'pickup'} to ${destination.displayName || 'destination'}`} className={className} line={route?.coordinates} footer={footer}
      markers={[{ ...pickup, kind: 'pickup', label: `Pickup: ${pickup.displayName || ''}` }, ...stops.filter(hasPoint).map((s) => ({ ...s, kind: 'stop', label: `Stop: ${s.displayName || ''}` })), { ...destination, kind: 'destination', label: `Destination: ${destination.displayName || ''}` }]}
      vehicles={vehiclePosition ? [{ id: 'live', type: vehicleType, label: 'Vehicle', active: true, ...vehiclePosition }] : []} />
  );
}
