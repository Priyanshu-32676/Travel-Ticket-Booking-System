import { useEffect, useId, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import RideMap, { hasPoint } from './RideMap';
import { fetchRoadRoute } from '../../services/locationService';
import { formatDuration, formatKm } from '../../utils/rideFormat';

const EMPTY = { distanceMeters: null, durationSeconds: null, routeGeometry: null, routeError: '' };

// Shows the road route between the chosen places, and tells the page its distance and time.
// With onPick the driver can say that they take another road of the map service. `near`: metres of the road that was chosen before.
const found = (r) => ({ routeStatus: 'success', distanceMeters: r.distanceMeters ?? 0, durationSeconds: r.durationSeconds ?? 0, routeGeometry: r.coordinates ?? [] });

export default function RideRouteMap({ pickup, destination, stops = [], onRouteStateChange, vehiclePosition = null, vehicleType, className, summary = true, near = null, onPick }) {
  const [roads, setRoads] = useState([]);
  const [picked, setPicked] = useState(0);
  const route = roads[picked] ?? null;
  const before = useRef(near);
  useEffect(() => { before.current = near; }, [near]);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const points = [pickup, ...stops, destination].filter(hasPoint);
  const key = points.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join('|');
  const ready = hasPoint(pickup) && hasPoint(destination);

  useEffect(() => {
    const tell = (state) => onRouteStateChange?.({ ...EMPTY, routeKey: key, ...state });
    setRoads([]); setPicked(0);
    setError('');
    if (!ready) { tell({ routeStatus: 'idle', routeKey: '' }); return undefined; }
    const ctrl = new AbortController();
    const fail = (message) => { setError(message); tell({ routeStatus: 'error', routeError: message }); };
    tell({ routeStatus: 'loading' });
    fetchRoadRoute(points, { signal: ctrl.signal }).then(({ route: first, others = [], error: err }) => {
      if (ctrl.signal.aborted) return;
      if (!first) { fail(err || 'The road route could not be found.'); return; }
      const list = [first, ...others], gap = (r) => Math.abs(r.distanceMeters - before.current);
      const i = before.current ? list.reduce((best, r, n) => (gap(r) < gap(list[best]) ? n : best), 0) : 0;
      setRoads(list); setPicked(i); tell(found(list[i]));
    }).catch((e) => { if (e?.name !== 'AbortError') fail('The road route could not be found.'); });
    return () => ctrl.abort();
  }, [key, ready, tick]);

  function pick(i) {
    setPicked(i);
    onRouteStateChange?.({ ...EMPTY, routeKey: key, ...found(roads[i]) });
    onPick({ key, meters: roads[i].distanceMeters });
  }
  const name = useId();
  if (!ready) return null;
  const choice = onPick && roads.length > 1 ? (
    <fieldset className="border-t border-slate-200 px-4 py-3 text-sm">
      <legend className="float-left mb-2 w-full font-semibold text-ink">Which road will you take?</legend>
      <div className="clear-both space-y-1.5">{roads.map((r, i) => (
        <label key={r.distanceMeters} className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3 ${i === picked ? 'border-ink bg-slate-50' : 'border-slate-200'}`}>
          <input type="radio" name={name} checked={i === picked} onChange={() => pick(i)} className="h-5 w-5 shrink-0 accent-[#101D3D]" />
          <span className="text-slate-700"><strong className="text-ink">{formatKm(r.distanceMeters)}</strong>, about {formatDuration(r.durationSeconds)}{i ? '' : ' · suggested by the map'}</span>
        </label>
      ))}</div>
      <p className="mt-2 text-slate-600">Choose only the road you really plan to drive. Passengers see it, and the cost is shared by its distance.</p>
    </fieldset>
  ) : null;
  const footer = choice || summary || error ? (<>{summary || error ? (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-2 text-sm">
      {route ? <p className="text-slate-700"><strong className="text-ink">{formatKm(route.distanceMeters)}</strong> by road, about <strong className="text-ink">{formatDuration(route.durationSeconds)}</strong></p>
        : error ? <p role="alert" className="text-rose-700">{error}</p> : <p role="status" className="text-slate-600">Finding the road route…</p>}
      {error ? <button type="button" onClick={() => setTick((t) => t + 1)} className="inline-flex min-h-[40px] items-center gap-1.5 font-semibold text-ink"><RotateCw className="h-4 w-4" aria-hidden="true" />Try again</button> : null}
    </div>
  ) : null}{choice}</>) : null;
  return (
    <RideMap label={`Route from ${pickup.displayName || 'pickup'} to ${destination.displayName || 'destination'}`} className={className} line={route?.coordinates} footer={footer}
      markers={[{ ...pickup, kind: 'pickup', label: `Pickup: ${pickup.displayName || ''}` }, ...stops.filter(hasPoint).map((s) => ({ ...s, kind: 'stop', label: `Stop: ${s.displayName || ''}` })), { ...destination, kind: 'destination', label: `Destination: ${destination.displayName || ''}` }]}
      vehicles={vehiclePosition ? [{ id: 'live', type: vehicleType, label: 'Vehicle', active: true, ...vehiclePosition }] : []} />
  );
}
