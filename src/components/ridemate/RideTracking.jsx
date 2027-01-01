import { Suspense, lazy, useEffect } from 'react';
import { Map as MapIcon, Radio, WifiOff } from 'lucide-react';
import useLiveTrack from './useLiveTrack';
import useRideSharing, { SHARING_PROBLEM } from './useRideSharing';
import { Button, Card, Notice, Skeleton } from './ui';
import { formatClock, formatDay, formatDuration, formatKm, formatRideTime } from '../../utils/rideFormat';
import { metersBetween } from '../../utils/rideTracking';
import { keepSignedIn } from '../../utils/sessionActivity';
import { BRAND } from '../../config/brand';

const HOUR = 3600000;
const RideRouteMap = lazy(() => import('./RideRouteMap'));
const RideMap = lazy(() => import('./RideMap'));

// The map of a confirmed ride on its booking page. It shows only positions the driver's phone really sent, and how old they are.
// The large map with everything that moves is the live trip page.
// enabled: undefined while it is not known yet.
export default function RideTracking({ booking, enabled }) {
  const track = useLiveTrack(booking.ride_id, Boolean(enabled));
  const driver = booking.role === 'driver', moving = booking.status === 'IN_PROGRESS';
  const opensAt = new Date(booking.departure_at).getTime() - HOUR; // the server refuses a position before that
  const { sharing, problem, start, stop } = useRideSharing(booking.ride_id, enabled === false, booking.id);
  useEffect(() => {
    if (!moving || !enabled) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') keepSignedIn(); }, 5000); // someone who follows the ride does not touch the phone
    return () => clearInterval(t);
  }, [moving, enabled]);

  const { fix, view, state, seconds, route, off, connected, now } = track;
  const fresh = state === 'live' || state === 'late';
  const left = fresh ? track.to(...(moving ? [booking.drop_lat, booking.drop_lon] : [booking.pickup_lat, booking.pickup_lon])) : null;
  const straight = fresh && !left && !off && !moving ? metersBetween([fix.lat, fix.lon], [booking.pickup_lat, booking.pickup_lon]) : null;
  const facts = [
    left ? [moving ? 'Left to go' : 'To the pickup', formatKm(left.meters)] : straight != null ? ['Distance to pickup', `${formatKm(straight)} in a straight line`] : null,
    left ? [moving ? 'Arrives about' : 'At the pickup about', `${formatClock(now + left.seconds * 1000)} (${formatDuration(left.seconds)}), without traffic`] : booking.estimated_arrival_at ? ['Planned arrival', formatClock(booking.estimated_arrival_at)] : null,
    fix ? ['Phone says it is exact to', `about ${Math.round(fix.accuracy)} m`] : null,
  ].filter(Boolean);
  const places = [{ latitude: booking.pickup_lat, longitude: booking.pickup_lon, displayName: booking.pickup_name }, { latitude: booking.drop_lat, longitude: booking.drop_lon, displayName: booking.drop_name }];
  const vehicle = view ? { latitude: view.at[0], longitude: view.at[1], accuracy: fix.accuracy, stale: !fresh } : null;

  return (
    <Card title="Live trip" action={connected ? null : <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900"><WifiOff className="h-4 w-4" aria-hidden="true" />Reconnecting…</span>}>
      <Suspense fallback={<Skeleton n={1} className="h-56" />}>
        {enabled && !track.loaded ? <Skeleton n={1} className="h-56" /> : route ? <RideMap label="Route of the ride" className="h-56 sm:h-96" line={route.line} vehicles={vehicle ? [{ id: 'live', type: booking.vehicle_type, label: 'Vehicle', active: true, ...vehicle }] : []}
          markers={places.map((p, i) => ({ ...p, kind: i ? 'destination' : 'pickup', label: `${i ? 'Destination' : 'Pickup'}: ${p.displayName}` }))} />
          : <RideRouteMap pickup={places[0]} destination={places[1]} summary={false} className="h-56 sm:h-96" vehicleType={booking.vehicle_type} vehiclePosition={vehicle} />}
      </Suspense>
      {enabled ? (
        <>
          <p role="status" className={`mt-4 flex items-center gap-2 text-sm font-semibold ${state === 'live' ? 'text-emerald-800' : fresh ? 'text-amber-800' : 'text-slate-700'}`}>
            <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fix ? (state === 'live' ? `Live · updated ${seconds} s ago` : fresh ? `Last position ${seconds} s ago` : `Not live · last seen ${formatRideTime(fix.time)}`) : driver ? 'You are not sharing your position.' : 'The driver is not sharing a position.'}</span>
          </p>
          {off ? <Notice tone="amber" className="mt-3">The driver took another road than the one on the map. {track.failed ? 'A new route is not available now.' : 'We are finding the new route.'}</Notice> : null}
          {facts.length ? <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl> : null}
          <Button className="mt-4 w-full" icon={MapIcon} to={`/customer/ridemate/trip/${booking.id}`}>Open live map</Button>
          {driver ? (
            <div className="mt-3 space-y-3">
              {sharing || now >= opensAt ? <Button variant={sharing ? 'secondary' : 'dark'} className="w-full" onClick={sharing ? stop : start}>{sharing ? 'Stop sharing' : 'Share my location'}</Button>
                : <p className="text-sm font-semibold text-ink">You can share your position from {formatClock(opensAt)}{now < opensAt - 20 * HOUR ? ` on ${formatDay(opensAt)}` : ''}, one hour before you leave.</p>}
              {problem ? <Notice tone="amber" role="alert">{SHARING_PROBLEM[problem] ?? problem}</Notice> : null}
              <p className="text-sm text-slate-600">Only confirmed passengers on this ride see it. Keep RideMate open and the screen on: a browser stops sending when you close it or lock the phone.</p>
            </div>
          ) : fix && !fresh ? <p className="mt-2 text-sm text-slate-600">The driver may have locked the phone or lost signal. The grey marker is the last known place.</p> : null}
          <p className="mt-3 text-sm text-slate-600">A position can be late, wrong or missing. Nobody at {BRAND} watches it. In danger, call 112. <a href="/ridemate/policies/gps-tracking" target="_blank" rel="noreferrer" className="rm-link">About tracking</a></p>
        </>
      ) : enabled === undefined ? null : <p className="mt-3 text-sm text-slate-600">Live location is not switched on yet. The map shows your planned route.</p>}
    </Card>
  );
}
