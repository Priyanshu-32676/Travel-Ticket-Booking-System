import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, CirclePlus, ListChecks, ReceiptIndianRupee, ShieldCheck, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import Landscape from '../../components/look/Landscape';
import RideChecklist from '../../components/ridemate/RideChecklist';
import { RideNearbyPassengers, RideSentOffers } from '../../components/ridemate/RideDriverRequests';
import RideDriverShares from '../../components/ridemate/RideDriverShares';
import RideOfferedCard from '../../components/ridemate/RideOfferedCard';
import RideTicket from '../../components/ridemate/RideTicket';
import RoleSwitch from '../../components/ridemate/RoleSwitch';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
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
  { to: `${P}/rides?tab=offered`, icon: ListChecks, tone: 'sun', label: 'My rides' }, { to: `${P}/vehicles`, icon: Car, tone: 'sky', label: 'Vehicles' },
  { to: `${P}/verification`, icon: ShieldCheck, tone: 'leaf', label: 'Verification' }, { to: `${P}/payments`, icon: ReceiptIndianRupee, tone: 'dusk', label: 'Payments' },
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
    <section aria-labelledby="offer-start" className="v-panel sm:!p-6">
      <h2 id="offer-start" className="rm-h2">Where are you driving?</h2>
      <p className="mb-3 mt-0.5 text-sm text-slate-600">Share the cost of a journey you make anyway.</p>
      <PlacePair plain={!phone} onSwap={() => setWay({ pickup: way.destination, destination: way.pickup })}>
        <RideLocationSelector bare={phone} value={way.pickup} onChange={set('pickup')} placeholder="Where do you start?" ariaLabel="Pickup location" />
        <RideLocationSelector bare={phone} value={way.destination} onChange={set('destination')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
      </PlacePair>
      <Button icon={CirclePlus} className="v-go mt-3 w-full" onClick={() => navigate(`${P}/offer`, { state: way.pickup || way.destination ? way : null })}>Offer a ride</Button>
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
    <li className="v-request rm-card p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3"><Person person={b.other} /><Badge tone="amber">{b.seats} seat{b.seats > 1 ? 's' : ''}</Badge></div>
      <p className="v-request-time">{formatDay(b.departure_at)}, {formatClock(b.departure_at)}</p>
      <RouteLine from={b.pickup_name} to={b.drop_name} />
      {b.note ? <p className="v-said mt-3">{b.note}</p> : null}
      <div className="v-answers mt-4"><Button busy={busy} onClick={() => answer(true)}>Accept</Button><Button variant="secondary" disabled={busy} onClick={() => answer(false)}>Decline</Button><Button variant="quiet" to={`${P}/bookings/${b.id}`}>Details</Button></div>
    </li>
  );
}

// The driver's own first screen: the road in front, and the next ride to offer.
function Head({ children }) {
  const phone = useMedia(PHONE);
  return (
    <>
      <div className="v-scene is-drive"><Landscape type="car" moving /><div className="v-scene-in"><h1 className="v-h1">Drive and share</h1><p className="v-hero-text">Empty seats? Take somebody along.</p></div></div>
      <div className="v-lift">{phone ? <RoleSwitch role="driver" className="v-role !mb-0" /> : null}{children}</div>
    </>
  );
}

export default function RideMateDriverPage() {
  const { flags } = useRide();
  const { loading, data, error, reload } = useLoad(load);
  if (loading) return <Head><Skeleton n={3} className="h-44" /></Head>;
  if (!data) return <Head><Failed message={error} onRetry={reload} /></Head>;
  const { verification, rides, bookings, reviews, payments } = data;
  if (!verification?.profile?.membership_status) return <Head><Empty art="car" title="Share your empty seats" text="Join RideMate, then add your licence and your vehicle. We check both before your first ride." action={<Button to={`${P}/join`}>Join RideMate</Button>} /></Head>;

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
      <Head>
      {error ? <div><Failed message={error} onRetry={reload} /></div> : null}
      {verification.rides_to_fix ? <Notice tone="red" title={`${verification.rides_to_fix} of your rides cannot start`} action={<Button small to={`${P}/verification`}>Check my papers</Button>}>Your papers no longer cover the date of the ride.</Notice> : null}
      {warnings.length ? (
        <Notice tone={warnings.some((w) => w.status === 'expired') ? 'red' : 'amber'} title={warnings.some((w) => w.status === 'expired') ? 'A paper has expired' : 'A paper expires soon'}>
          <ul>{warnings.map((w) => <li key={`${w.item}${w.vehicle?.id ?? ''}`}>{ITEMS[w.item].label}{w.vehicle ? ` of ${w.vehicle.manufacturer} ${w.vehicle.model}` : ''}: {w.status === 'expired' ? 'expired' : `${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left`}. <Button variant="quiet" small className="!-my-2 !min-h-0 !px-0 !py-2 underline" to={w.to}>Send the new one</Button></li>)}</ul>
        </Notice>
      ) : null}
      {open && ready ? <OfferStart /> : null}
      </Head>
      <div className="v-page items-start">
        <div className="min-w-0 space-y-7">
          <nav aria-label="Shortcuts" className="v-quick">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="press"><span className={`v-quick-icon is-${l.tone}`}><l.icon className="h-[22px] w-[22px]" aria-hidden="true" /></span>{l.label}</Link>)}
          </nav>
          {ready ? null : <Card title="Before your first ride" text={`${progress(steps)} of ${steps.length} checks done. Each point is checked by a person in our team.`}><RideChecklist steps={steps} /></Card>}
          {requests.length ? <section aria-labelledby="seat-requests"><h2 id="seat-requests" className="rm-h2 mb-3">Seat requests</h2><ul className="space-y-4">{requests.map((b) => <SeatRequest key={b.id} booking={b} onDone={reload} />)}</ul></section> : null}
          {accepted.length ? <section aria-labelledby="accepted"><h2 id="accepted" className="rm-h2 mb-3">{accepted.some((b) => b.status !== 'CONFIRMED') ? 'Active trips' : 'Accepted passengers'}</h2><ul className="grid grid-cols-1 gap-4 md:grid-cols-2">{accepted.map((b) => <li key={b.id}><RideTicket booking={b} /></li>)}</ul></section> : null}
          {offered.length ? (
            <section aria-labelledby="offered"><div className="mb-3 flex items-center justify-between"><h2 id="offered" className="rm-h2">Rides I offer</h2>{offered.length > 3 ? <Button small variant="quiet" to={`${P}/rides?tab=offered`}>All {offered.length}</Button> : null}</div><ul className="space-y-4">{offered.slice(0, 3).map((r) => <li key={r.id}><RideOfferedCard ride={r} onChange={reload} /></li>)}</ul></section>
          ) : ready && !open ? <Empty art="car" title="You are ready" text="You can publish your first ride when we open your state." /> : null}
          {ready && open ? <><RideSentOffers /><RideNearbyPassengers /></> : null}
        </div>
        <div className="space-y-5">
          <Card title="My vehicles" action={<Button small variant="quiet" to={`${P}/vehicles`}>Manage</Button>}>
            {active.length ? <ul className="space-y-2 text-sm">{active.map((v) => <li key={v.id} className="v-parked"><VehicleCardArtwork type={v.vehicle_type} colour={v.vehicle_colour} className="w-[76px] shrink-0" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{v.manufacturer} {v.model}</span><span className="text-slate-600">{formatRegistrationNumber(v.registration_number)}</span></span>{v.checks.every((c) => !c.required || c.status === 'approved') && v.licence_fits !== false ? <Badge tone="green">Ready</Badge> : <Badge tone={v.verification_status === 'rejected' ? 'red' : 'amber'}>{v.verification_status === 'rejected' ? 'Not approved' : 'Not ready'}</Badge>}</li>)}</ul>
              : <Button variant="secondary" className="w-full" icon={CirclePlus} to={`${P}/vehicles/new`}>Add vehicle</Button>}
          </Card>
          <Card title="My record">
            <dl className="v-tally">
              <div><dt>Rating</dt><dd>{average ? <><span className="v-tally-n">{average}<Star className="h-5 w-5 fill-amber-400 text-amber-500" aria-hidden="true" /></span>from {reviews.length}{reviews.length === 30 ? ' latest' : ''} review{reviews.length === 1 ? '' : 's'}</> : 'No reviews yet'}</dd></div>
              <div><dt>Completed rides</dt><dd><span className="v-tally-n">{done}</span>{rides.length >= 50 ? 'recent' : ''}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2"><Button small variant="secondary" to={`${P}/rides?tab=history`}>Ride history</Button><Button small variant="quiet" to={`${P}/account#reviews`}>Reviews</Button></div>
          </Card>
          {payments?.length || flags?.payments_enabled ? <RideDriverShares rows={payments ?? []} /> : null}
        </div>
      </div>
    </>
  );
}
