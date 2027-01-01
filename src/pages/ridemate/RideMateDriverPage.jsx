import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, CirclePlus, ListChecks, ReceiptIndianRupee, ShieldCheck, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideChecklist from '../../components/ridemate/RideChecklist';
import { RideNearbyPassengers, RideSentOffers } from '../../components/ridemate/RideDriverRequests';
import RideDriverShares from '../../components/ridemate/RideDriverShares';
import RideOfferedCard from '../../components/ridemate/RideOfferedCard';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import useHere from '../../components/ridemate/useHere';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { useRide } from '../../components/ridemate/rideContext';
import { Badge, Button, Card, Empty, Failed, Notice, Person, PlacePair, RouteLine, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { getMyRideBookings, getMyRideReviews, respondRideBooking } from '../../services/rideBookingService';
import { getMyRideVerification } from '../../services/rideMemberService';
import { getMyRidePayments } from '../../services/ridePaymentService';
import { getMyRides } from '../../services/rideService';
import { ACTIVE_BOOKING, formatClock, formatDay } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { ITEMS, driverSteps, expiryWarnings, progress } from '../../utils/rideOnboarding';

const P = '/customer/ridemate';
const load = async () => {
  const [v, r, b, s, p] = await Promise.all([getMyRideVerification(), getMyRides(), getMyRideBookings('driver'), getMyRideReviews(), getMyRidePayments('driver')]);
  return { data: { verification: v.data, rides: r.data, bookings: b.data, reviews: s.data, payments: p.data }, error: v.error || r.error || b.error };
};

const LINKS = [
  { to: `${P}/rides?tab=offered`, icon: ListChecks, label: 'My rides' }, { to: `${P}/vehicles`, icon: Car, label: 'Vehicles' },
  { to: `${P}/verification`, icon: ShieldCheck, label: 'Verification' }, { to: `${P}/payments`, icon: ReceiptIndianRupee, label: 'Payments' },
];

// The way of the next ride. The five steps of the offer go on from here.
function OfferStart() {
  const navigate = useNavigate();
  const phone = useMedia(PHONE);
  const { here } = useHere();
  const [way, setWay] = useState({ pickup: here ?? null, destination: null });
  useEffect(() => { if (here) setWay((w) => (w.pickup ? w : { ...w, pickup: here })); }, [here]);
  const set = (key) => (place) => setWay((w) => ({ ...w, [key]: place }));
  return (
    <section aria-labelledby="offer-start" className="rm-card p-3.5 sm:p-5">
      <h2 id="offer-start" className="rm-h2">Where are you driving?</h2>
      <p className="mb-3 mt-0.5 text-sm text-slate-600">Share the cost of a journey you make anyway.</p>
      <PlacePair plain={!phone} onSwap={() => setWay({ pickup: way.destination, destination: way.pickup })}>
        <RideLocationSelector bare={phone} value={way.pickup} onChange={set('pickup')} placeholder="Where do you start?" ariaLabel="Pickup location" />
        <RideLocationSelector bare={phone} value={way.destination} onChange={set('destination')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
      </PlacePair>
      <Button icon={CirclePlus} className="mt-3 w-full !min-h-[52px] !text-base sm:w-auto sm:!px-8" onClick={() => navigate(`${P}/offer`, { state: way.pickup || way.destination ? way : null })}>Offer a ride</Button>
    </section>
  );
}

function SeatRequest({ booking: b, onDone }) {
  const [busy, setBusy] = useState(false);
  async function answer(accept) {
    if (!accept && !await ask({ title: 'Decline this passenger?', text: 'They are told that the seat is not available.', confirm: 'Decline', danger: true })) return;
    setBusy(true);
    const { error } = await respondRideBooking(b.id, accept);
    setBusy(false);
    if (error) toast.error(error); else toast.success(accept ? 'Passenger accepted' : 'Request declined');
    onDone();
  }
  return (
    <li className="rm-card p-4 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3"><Person person={b.other} /><Badge tone="amber">{b.seats} seat{b.seats > 1 ? 's' : ''}</Badge></div>
      <p className="mb-2 text-sm font-semibold text-slate-600">{formatDay(b.departure_at)}, {formatClock(b.departure_at)}</p>
      <RouteLine from={b.pickup_name} to={b.drop_name} />
      {b.note ? <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{b.note}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2"><Button small busy={busy} onClick={() => answer(true)}>Accept</Button><Button small variant="secondary" disabled={busy} onClick={() => answer(false)}>Decline</Button><Button small variant="quiet" to={`${P}/bookings/${b.id}`}>Details</Button></div>
    </li>
  );
}

export default function RideMateDriverPage() {
  const { flags } = useRide();
  const { loading, data, error, reload } = useLoad(load);
  if (loading) return <Skeleton n={3} className="h-44" />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { verification, rides, bookings, reviews, payments } = data;
  if (!verification?.profile?.membership_status) return <Empty art="car" title="Share your empty seats" text="Join RideMate, then add your licence and your vehicle. We check both before your first ride." action={<Button to={`${P}/join`}>Join RideMate</Button>} />;

  const steps = driverSteps(verification);
  const ready = Boolean(verification.badges.driver);
  const open = Boolean(flags?.public_rides_enabled);
  const warnings = expiryWarnings(verification);
  const requests = bookings.filter((b) => b.status === 'REQUESTED');
  const accepted = bookings.filter((b) => ACTIVE_BOOKING.includes(b.status)).sort((a, b) => (a.departure_at < b.departure_at ? -1 : 1));
  const offered = rides.filter((r) => ['DRAFT', 'PUBLISHED', 'FULL', 'IN_PROGRESS'].includes(r.status)).sort((a, b) => (a.departure_at < b.departure_at ? -1 : 1));
  const active = verification.vehicles;
  const average = reviews.length ? (reviews.reduce((n, r) => n + r.rating, 0) / reviews.length).toFixed(1) : null;
  const done = rides.filter((r) => r.status === 'COMPLETED').length;
  return (
    <>
      <h1 className="rm-h1 mb-5">Drive and share</h1>
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {verification.rides_to_fix ? <Notice tone="red" className="mb-5" title={`${verification.rides_to_fix} of your rides cannot start`} action={<Button small to={`${P}/verification`}>Check my papers</Button>}>Your papers no longer cover the date of the ride.</Notice> : null}
      {warnings.length ? (
        <Notice tone={warnings.some((w) => w.status === 'expired') ? 'red' : 'amber'} className="mb-5" title={warnings.some((w) => w.status === 'expired') ? 'A paper has expired' : 'A paper expires soon'}>
          <ul>{warnings.map((w) => <li key={`${w.item}${w.vehicle?.id ?? ''}`}>{ITEMS[w.item].label}{w.vehicle ? ` of ${w.vehicle.manufacturer} ${w.vehicle.model}` : ''}: {w.status === 'expired' ? 'expired' : `${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left`}. <Button variant="quiet" small className="!-my-2 !min-h-0 !px-0 !py-2 underline" to={w.to}>Send the new one</Button></li>)}</ul>
        </Notice>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {open && ready ? <OfferStart /> : null}
          <nav aria-label="Shortcuts" className="quick-row">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="quick-pick"><span className="quick-icon"><l.icon className="h-[22px] w-[22px]" aria-hidden="true" /></span>{l.label}</Link>)}
          </nav>
          {ready ? null : <Card title="Before your first ride" text={`${progress(steps)} of ${steps.length} checks done. Each point is checked by a person in our team.`}><RideChecklist steps={steps} /></Card>}
          {requests.length ? <section aria-labelledby="seat-requests"><h2 id="seat-requests" className="rm-h2 mb-3">Seat requests</h2><ul className="space-y-4">{requests.map((b) => <SeatRequest key={b.id} booking={b} onDone={reload} />)}</ul></section> : null}
          {accepted.length ? <section aria-labelledby="accepted"><h2 id="accepted" className="rm-h2 mb-3">{accepted.some((b) => b.status !== 'CONFIRMED') ? 'Active trips' : 'Accepted passengers'}</h2><ul className="space-y-4">{accepted.map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul></section> : null}
          {offered.length ? (
            <section aria-labelledby="offered"><div className="mb-3 flex items-center justify-between"><h2 id="offered" className="rm-h2">Rides I offer</h2>{offered.length > 3 ? <Button small variant="quiet" to={`${P}/rides?tab=offered`}>All {offered.length}</Button> : null}</div><ul className="space-y-4">{offered.slice(0, 3).map((r) => <li key={r.id}><RideOfferedCard ride={r} onChange={reload} /></li>)}</ul></section>
          ) : ready && !open ? <Empty art="car" title="You are ready" text="You can publish your first ride when we open your state." /> : null}
          {ready && open ? <><RideSentOffers /><RideNearbyPassengers /></> : null}
        </div>
        <div className="space-y-6 lg:col-span-4">
          <Card title="My vehicles" action={<Button small variant="quiet" to={`${P}/vehicles`}>Manage</Button>}>
            {active.length ? <ul className="divide-y divide-slate-100 text-sm">{active.map((v) => <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"><span className="min-w-0"><span className="block truncate font-semibold text-ink">{v.manufacturer} {v.model}</span><span className="text-slate-600">{formatRegistrationNumber(v.registration_number)}</span></span>{v.checks.every((c) => !c.required || c.status === 'approved') && v.licence_fits !== false ? <Badge tone="green">Ready</Badge> : <Badge tone={v.verification_status === 'rejected' ? 'red' : 'amber'}>{v.verification_status === 'rejected' ? 'Not approved' : 'Not ready'}</Badge>}</li>)}</ul>
              : <Button variant="secondary" className="w-full" icon={CirclePlus} to={`${P}/vehicles/new`}>Add vehicle</Button>}
          </Card>
          <Card title="My record">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-600">Rating</dt><dd className="font-semibold text-ink">{average ? <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true" />{average} from {reviews.length}{reviews.length === 30 ? ' latest' : ''} review{reviews.length === 1 ? '' : 's'}</span> : 'No reviews yet'}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-slate-600">Completed rides</dt><dd className="font-semibold text-ink">{done}{rides.length >= 50 ? ' recent' : ''}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3"><Button small variant="secondary" to={`${P}/rides?tab=history`}>Ride history</Button><Button small variant="quiet" to={`${P}/account#reviews`}>Reviews</Button></div>
          </Card>
          {payments?.length || flags?.payments_enabled ? <RideDriverShares rows={payments ?? []} /> : null}
        </div>
      </div>
    </>
  );
}
