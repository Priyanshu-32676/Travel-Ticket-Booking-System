import { Suspense, lazy, useEffect, useState } from 'react';
import { Radio, WifiOff } from 'lucide-react';
import useRideSharing, { SHARING_PROBLEM } from './useRideSharing';
import { Button, Card, Notice, Skeleton } from './ui';
import { formatClock, formatDay, formatDuration, formatKm, formatRideTime } from '../../utils/rideFormat';
import { metersBetween, positionAge, remainingOnRoute } from '../../utils/rideTracking';
import { keepSignedIn } from '../../utils/sessionActivity';
import { BRAND } from '../../config/brand';

const HOUR = 3600000;
const RideRouteMap = lazy(() => import('./RideRouteMap'));

// The map of a confirmed ride. It shows only positions the driver's phone really sent, and how old they are.
export default function RideTracking({ booking, position, enabled, connected }) {
  const [route, setRoute] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const driver = booking.role === 'driver';
  const opensAt = new Date(booking.departure_at).getTime() - HOUR; // the server refuses a position before that
  const { sharing, problem, start, stop } = useRideSharing(booking.ride_id, enabled);
  const moving = booking.status === 'IN_PROGRESS';
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      if (moving && enabled && document.visibilityState === 'visible') keepSignedIn(); // someone who follows the ride does not touch the phone
    }, 5000);
    return () => clearInterval(t);
  }, [moving, enabled]);

  const age = positionAge(position, now);
  const left = age?.live && moving ? remainingOnRoute(position, route) : null;
  const toPickup = age?.live && !moving ? metersBetween([position.lat, position.lon], [booking.pickup_lat, booking.pickup_lon]) : null;
  const facts = [
    left ? ['Left to go', formatKm(left.meters)] : toPickup != null ? ['Distance to pickup', `${formatKm(toPickup)} in a straight line`] : null,
    left ? ['Arrives about', `${formatClock(now + left.seconds * 1000)} (${formatDuration(left.seconds)}), without traffic`] : booking.estimated_arrival_at ? ['Planned arrival', formatClock(booking.estimated_arrival_at)] : null,
    position?.accuracy_meters ? ['Phone says it is exact to', `about ${position.accuracy_meters} m`] : null,
  ].filter(Boolean);

  return (
    <Card title="Live trip" action={connected ? null : <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900"><WifiOff className="h-4 w-4" aria-hidden="true" />Reconnecting…</span>}>
      <Suspense fallback={<Skeleton n={1} className="h-72" />}>
        <RideRouteMap pickup={{ latitude: booking.pickup_lat, longitude: booking.pickup_lon, displayName: booking.pickup_name }} destination={{ latitude: booking.drop_lat, longitude: booking.drop_lon, displayName: booking.drop_name }}
          onRouteStateChange={setRoute} summary={false} className="h-72 sm:h-96" vehicleType={booking.vehicle_type}
          vehiclePosition={position ? { latitude: position.lat, longitude: position.lon, accuracy: position.accuracy_meters, stale: !age.live } : null} />
      </Suspense>
      {enabled ? (
        <>
          <p role="status" className={`mt-4 flex items-center gap-2 text-sm font-semibold ${age?.live ? 'text-emerald-800' : 'text-slate-700'}`}>
            <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{age ? (age.live ? `Live · updated ${age.seconds} s ago` : `Not live · last seen ${formatRideTime(position.updated_at)}`) : driver ? 'You are not sharing your position.' : 'The driver is not sharing a position.'}</span>
          </p>
          {facts.length ? <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl> : null}
          {driver ? (
            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
              {sharing || now >= opensAt ? <Button variant={sharing ? 'secondary' : 'dark'} onClick={sharing ? stop : start}>{sharing ? 'Stop sharing' : 'Share my location'}</Button>
                : <p className="text-sm font-semibold text-ink">You can share your position from {formatClock(opensAt)}{now < opensAt - 20 * HOUR ? ` on ${formatDay(opensAt)}` : ''}, one hour before you leave.</p>}
              {problem ? <Notice tone="amber" role="alert">{SHARING_PROBLEM[problem] ?? problem}</Notice> : null}
              <p className="text-sm text-slate-600">Only confirmed passengers on this ride see it. Keep this page open and the screen on: a browser stops sending when you close it or lock the phone.</p>
            </div>
          ) : age && !age.live ? <p className="mt-2 text-sm text-slate-600">The driver may have locked the phone or lost signal. The grey marker is the last known place.</p> : null}
        </>
      ) : null}
      {enabled ? <p className="mt-2 text-sm text-slate-600">A position can be late, wrong or missing. Nobody at {BRAND} watches it. In danger, call 112. <a href="/ridemate/policies/gps-tracking" target="_blank" rel="noreferrer" className="rm-link">About tracking</a></p> : <p className="mt-3 text-sm text-slate-600">Live location is not switched on yet. The map shows your planned route.</p>}
    </Card>
  );
}
