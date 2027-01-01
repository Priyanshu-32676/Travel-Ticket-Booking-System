import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Car, Phone, Unlink } from 'lucide-react';
import Backdrop from '../../components/look/Backdrop';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import { Button, Card, Empty, Failed, Notice, RouteLine, Skeleton } from '../../components/ridemate/ui';
import { getSharedTrip } from '../../services/rideBookingService';
import { VEHICLE_LABELS, formatClock, formatDay, formatRideTime } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { positionAge } from '../../utils/rideTracking';
import { BRAND } from '../../config/brand';

const RideMap = lazy(() => import('../../components/ridemate/RideMap'));
const TEXT = { CONFIRMED: 'has a seat on this ride. It has not started yet.', DRIVER_ARRIVED: 'is meeting the driver at the pickup.', IN_PROGRESS: 'is on the way.', COMPLETED: 'has arrived. The trip is over.', NO_SHOW: 'did not travel on this ride.' };
const DRIVER_TEXT = { CONFIRMED: 'is driving this ride. It has not started yet.', DRIVER_ARRIVED: 'is at a pickup point.', IN_PROGRESS: 'is on the way.', COMPLETED: 'has finished this trip.' };

// What family and friends see after a traveller sent them a trip link. No account is needed.
export default function SharedTripPage() {
  const token = useLocation().hash.slice(1);
  const [state, setState] = useState({ loading: true, trip: null, error: '', at: 0 });
  const load = useCallback(async () => {
    if (!/^[0-9a-f]{64}$/.test(token)) { setState({ loading: false, trip: null, error: '', at: Date.now() }); return; }
    const { data, error } = await getSharedTrip(token);
    setState((s) => ({ loading: false, trip: error ? s.trip : data, error: error || '', at: error ? s.at : Date.now() }));
  }, [token]);
  const over = state.trip && !['CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(state.trip.status);

  useEffect(() => { // private pages stay out of search engines
    const own = document.head.querySelector('meta[name=robots]') ? null : Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' });
    if (own) document.head.append(own);
    const before = document.title;
    document.title = `Shared trip | ${BRAND} RideMate`;
    return () => { own?.remove(); document.title = before; };
  }, []);
  useEffect(() => {
    load();
    if (over) return undefined;
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(again, 30000);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again); };
  }, [load, over]);

  const { trip } = state;
  const age = positionAge(trip?.position, state.at);
  return (
    <div className="shell is-public">
      <Backdrop />
      <header className="mx-auto flex h-16 w-full max-w-2xl items-center px-4"><Link to="/ridemate" className="v-display text-xl font-extrabold text-ink">{BRAND} <span className="text-action-700">RideMate</span></Link></header>
      <main className="badge-room mx-auto w-full max-w-2xl space-y-4 px-4 pb-10 pt-3">
        {state.loading ? <Skeleton n={2} className="h-44" /> : !trip && state.error ? <Failed message={state.error} onRetry={load} /> : !trip ? (
          <><h1 className="rm-h1">This trip link does not work</h1><Empty icon={Unlink} title="Ask the traveller for a new link" text="This one has ended, was stopped, or was not copied completely." /></>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="rm-h1">{trip.traveller}&rsquo;s trip</h1><p className="mt-1 text-slate-700">{trip.traveller} {(trip.is_driver ? DRIVER_TEXT : TEXT)[trip.status] ?? 'is not travelling on this ride. It was cancelled.'}</p></div><RideStatusBadge status={trip.status} /></div>
            {state.error ? <Notice tone="amber" role="status">No connection. This is how it was at {formatClock(state.at)}.</Notice> : null}
            <Card title={`${formatDay(trip.departure_at)}, ${formatClock(trip.departure_at)}`}>
              <RouteLine from={trip.from} to={trip.to} fromTime={formatClock(trip.departure_at)} toTime={trip.estimated_arrival_at ? `about ${formatClock(trip.estimated_arrival_at)}` : ''} />
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-sm">
                {trip.driver ? <div><dt className="text-slate-600">Driver</dt><dd className="font-semibold text-ink">{trip.driver}</dd></div> : null}
                <div><dt className="text-slate-600">Number plate</dt><dd className="font-bold tracking-wide text-ink">{formatRegistrationNumber(trip.registration)}</dd></div>
                <div><dt className="text-slate-600">{VEHICLE_LABELS[trip.vehicle_type] ?? 'Vehicle'}</dt><dd className="font-semibold text-ink">{trip.vehicle}</dd></div>
                {trip.started_at ? <div><dt className="text-slate-600">Started</dt><dd className="font-semibold text-ink">{formatClock(trip.started_at)}</dd></div> : null}
                {trip.completed_at ? <div><dt className="text-slate-600">Ended</dt><dd className="font-semibold text-ink">{formatClock(trip.completed_at)}</dd></div> : null}
              </dl>
            </Card>
            {trip.position ? (
              <Card title="Where the vehicle is" text={age.live ? 'Sent by the driver’s phone less than a minute ago.' : `Not live. Last seen ${formatRideTime(trip.position.updated_at)}.`}>
                <Suspense fallback={<Skeleton n={1} className="h-64" />}><RideMap label="Position of the vehicle" className="h-64 sm:h-80" markers={[]} vehicles={[{ id: 'live', type: trip.vehicle_type, label: 'Vehicle', active: true, latitude: trip.position.lat, longitude: trip.position.lon, accuracy: trip.position.accuracy_meters, stale: !age.live }]} /></Suspense>
              </Card>
            ) : over ? null : <p className="flex items-center gap-2 text-sm text-slate-600"><Car className="h-4 w-4 shrink-0" aria-hidden="true" />No position is shared for this trip. The status above updates on its own.</p>}
            <Notice title="Worried about them?" action={<Button small variant="danger" href="tel:112" icon={Phone}>Call 112</Button>}>Call the traveller first. In danger, call 112. {BRAND} does not run an emergency service.</Notice>
          </>
        )}
      </main>
    </div>
  );
}
