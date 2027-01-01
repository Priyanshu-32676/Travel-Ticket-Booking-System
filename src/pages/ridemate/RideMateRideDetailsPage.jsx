import { Suspense, lazy, useCallback } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { CarFront, ChevronDown, ShieldCheck } from 'lucide-react';
import RideBookingForm from '../../components/ridemate/RideBookingForm';
import { RideLimitsNote } from '../../components/ridemate/RideLimits';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import { Button, Card, Empty, Notice, PageTitle, Person, RouteLine, Skeleton, useLoad } from '../../components/ridemate/ui';
import { getRideDetails } from '../../services/rideService';
import { LUGGAGE_LABELS, formatClock, formatDay, formatDuration, isTwoWheeler } from '../../utils/rideFormat';

const RideRouteMap = lazy(() => import('../../components/ridemate/RideRouteMap'));

export default function RideMateRideDetailsPage() {
  const { rideId } = useParams();
  const { state: search } = useLocation();
  const { loading, data: ride, error, reload } = useLoad(useCallback(() => getRideDetails(rideId), [rideId]));
  const back = { to: '/customer/ridemate/find', label: 'Find a ride' };

  if (loading) return <Skeleton n={2} className="h-56" />;
  if (error || !ride) {
    return <Empty icon={CarFront} title="Ride Unavailable" text={error || 'This ride is full, cancelled or already over.'} action={<><Button to={back.to}>Back to search</Button><Button variant="secondary" onClick={reload}>Try again</Button></>} />;
  }
  const status = String(ride.status).toUpperCase();
  const closed = ['CANCELLED', 'EXPIRED', 'COMPLETED', 'IN_PROGRESS'].includes(status) || (ride.remaining_seats === 0 && !search?.pickup);
  const twoWheeler = isTwoWheeler(ride.vehicle_type);
  const facts = [
    ['Vehicle', `${ride.vehicle_colour ?? ''} ${ride.manufacturer} ${ride.model}`.trim()], ['Number plate', ride.masked_registration], ['Luggage', LUGGAGE_LABELS[ride.luggage_allowance] ?? 'Ask the driver'],
    twoWheeler ? ['Helmet', ride.helmet_available ? 'The driver brings one' : 'Bring your own'] : ['AC', ride.ac_available ? 'Yes' : 'No'],
    ['Smoking', ride.smoking_allowed ? 'Allowed' : 'Not allowed'], ['Pets', ride.pets_allowed ? 'Allowed' : 'Not allowed'], ['Insurance document', { reviewed: 'Read by a person', submitted: 'Submitted, not checked yet' }[ride.insurance?.document] ?? 'Not checked'],
    ['Cover confirmed by insurer', ride.insurance?.cover === 'confirmed' ? (ride.insurance.passengers ? 'Yes, with passengers' : 'Yes, passengers not confirmed') : 'Not confirmed'],
  ];

  return (
    <>
      <PageTitle keep back={back} title={`${formatDay(ride.departure_at)}, ${formatClock(ride.departure_at)}`} text={`Ride ${ride.ride_reference}`} action={status !== 'PUBLISHED' ? <RideStatusBadge status={status} /> : null} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <RouteLine from={ride.pickup_name} to={ride.destination_name} stops={(ride.stops ?? []).map((name, i) => ({ name, time: ride.stop_times?.[i] ? `about ${formatClock(ride.stop_times[i])}` : '' }))} fromTime={formatClock(ride.departure_at)} toTime={formatClock(ride.estimated_arrival_at)} />
          <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-200 pt-4 text-sm">
            <div><dt className="text-slate-600">Distance</dt><dd className="font-semibold text-ink">{ride.distance_km ? `${ride.distance_km} km` : '—'}</dd></div>
            <div><dt className="text-slate-600">Duration</dt><dd className="font-semibold text-ink">{ride.duration_minutes ? formatDuration(ride.duration_minutes * 60) : '—'}</dd></div>
            <div><dt className="text-slate-600">Seats left</dt><dd className="font-semibold text-ink">{ride.remaining_seats ?? 0}</dd></div>
          </dl>
        </Card>

        <Card title="Driver" className="lg:col-span-7">
          <Person person={ride.driver ?? { name: ride.driver_name, verified: ride.driver_verified, rating: ride.driver_rating, review_count: ride.driver_review_count, completed_rides: ride.driver_completed_rides }} />
          {ride.notes ? <blockquote className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">{ride.notes}</blockquote> : null}
        </Card>

        <div className="lg:sticky lg:top-24 lg:col-span-5 lg:col-start-8 lg:row-span-4 lg:row-start-1">
          {ride.is_owner ? <Card title="This is your ride" text="See who has asked for a seat, or change the ride."><div className="flex flex-wrap gap-3"><Button to="/customer/ridemate/rides?tab=requests">Seat requests</Button><Button variant="secondary" to="/customer/ridemate/rides?tab=offered">Manage ride</Button></div></Card>
            : closed && !ride.my_booking_id ? <Notice tone="amber" title={ride.remaining_seats === 0 && status === 'PUBLISHED' ? 'This ride is full' : 'You cannot book this ride any more'} action={<Button to={back.to} small variant="dark">Find another ride</Button>} />
              : <RideBookingForm ride={ride} initial={search || {}} />}
        </div>

        <Card title="Vehicle and rules" className="lg:col-span-7">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <VehicleCardArtwork type={ride.vehicle_type} className="h-16 w-auto" />
            <dl className="grid min-w-[240px] flex-1 grid-cols-2 gap-3 text-sm">{facts.map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl>
          </div>
          <details className="group mt-4 border-t border-slate-200 pt-1"><summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">Waiting, cancelling and the start code<ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
          <ul className="space-y-2 pb-1 text-sm text-slate-700">
            <li>The driver waits up to {ride.waiting_time_minutes ?? 10} minutes at the pickup. After that you can be marked as not present.</li>
            <li>You can cancel until the ride starts. There is no cancellation fee, and the driver sees your reason. <a href="/ridemate/policies/cancellation" className="rm-link">Cancellation policy</a></li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />The full number plate appears after confirmation. Give your 6-digit start code only when you are at the right vehicle.</li>
          </ul></details>
          <RideLimitsNote className="border-t border-slate-200 pt-4" />
        </Card>

        {ride.pickup_lat && ride.dest_lat ? (
          <div className="lg:col-span-7">
            <Suspense fallback={<Skeleton n={1} className="h-72" />}>
              <RideRouteMap pickup={{ latitude: ride.pickup_lat, longitude: ride.pickup_lon, displayName: ride.pickup_name }} destination={{ latitude: ride.dest_lat, longitude: ride.dest_lon, displayName: ride.destination_name }} summary={false} near={ride.distance_km ? ride.distance_km * 1000 : null} />
            </Suspense>
            <p className="mt-2 text-sm text-slate-600">The start and end are shown to about 1 km. Exact points are shared after confirmation.</p>
          </div>
        ) : null}
      </div>
    </>
  );
}
