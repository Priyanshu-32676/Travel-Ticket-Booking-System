import { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Briefcase, CalendarClock, Clock3, GraduationCap, Home, Inbox, LifeBuoy, ListChecks, MapPin, Megaphone, ReceiptIndianRupee, Route } from 'lucide-react';
import Vehicle from '../../components/art/Vehicles';
import { AuthContext } from '../../context/AuthContext';
import useMedia, { PHONE } from '../../hooks/useMedia';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideCard from '../../components/ridemate/RideCard';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideNear from '../../components/ridemate/RideNear';
import RideRequestCard, { requestStatus } from '../../components/ridemate/RideRequestCard';
import { useSavedPlaces } from '../../components/ridemate/RideSavedPlaces';
import { useSavedRoutes } from '../../components/ridemate/RideSavedRoutes';
import useHere from '../../components/ridemate/useHere';
import RideSearchForm, { searchProblem } from '../../components/ridemate/RideSearchForm';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Card, Failed, Notice, Skeleton, useLoad } from '../../components/ridemate/ui';
import { toLocation } from '../../services/ridePlaceService';
import { getMyRideBookings } from '../../services/rideBookingService';
import { getMyRideVerification } from '../../services/rideMemberService';
import { getMyPassengerRideRequests, getMyRideInvites, getNearbyRides } from '../../services/rideService';
import { isLiveBooking } from '../../utils/rideFormat';
import { memberSteps } from '../../utils/rideOnboarding';
import { getRecentSearches, startingSearch } from '../../utils/rideSearch';

const P = '/customer/ridemate';
const load = async () => {
  const [v, b, q, i] = await Promise.all([getMyRideVerification(), getMyRideBookings('passenger'), getMyPassengerRideRequests(), getMyRideInvites()]);
  return { data: { verification: v.data, bookings: b.data, requests: q.data, invites: i.data }, error: v.error || b.error };
};
const ICON = { home: Home, college: GraduationCap, work: Briefcase };
const ORDER = { IN_PROGRESS: 0, DRIVER_ARRIVED: 1, CONFIRMED: 2, REQUESTED: 3 };
const LINKS = [
  { to: `${P}/request`, icon: Megaphone, label: 'Request a ride', count: 'invites' }, { to: `${P}/rides`, icon: ListChecks, label: 'My rides' },
  { to: `${P}/payments`, icon: ReceiptIndianRupee, label: 'Payments' }, { to: `${P}/safety`, icon: LifeBuoy, label: 'Safety' },
];

// Places that are kept and ways of the last searches: one touch starts the search.
function RideAgain({ places, recent, onPlace, onRoute }) {
  const routes = useSavedRoutes(true);
  const chip = 'rm-chip press shrink-0 whitespace-nowrap';
  const list = [
    ...(routes ?? []).map((r) => <button key={`r${r.id}`} type="button" title={`${r.from.displayName} to ${r.to.displayName}`} onClick={() => onRoute({ pickup: r.from, destination: r.to })} className={chip}><Route className="h-4 w-4 text-slate-500" aria-hidden="true" />{r.label}</button>),
    ...(places ?? []).map((p) => { const Icon = ICON[p.label.toLowerCase()] ?? MapPin; return <button key={p.id} type="button" title={p.name} onClick={() => onPlace(p)} className={chip}><Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />{p.label}</button>; }),
  ];
  return (
    <>
      {list.length ? <div role="group" aria-label="Saved places" className="rm-scroll -mx-3.5 flex gap-2 overflow-x-auto px-3.5 py-0.5 sm:-mx-5 sm:px-5">{list}</div> : null}
      {recent.length ? <ul aria-label="Recent searches">{recent.slice(0, 3).map((r) => <li key={`${r.pickup.latitude}${r.destination.longitude}`}><button type="button" onClick={() => onRoute({ pickup: r.pickup, destination: r.destination })} className="flex min-h-[48px] w-full items-center gap-3 rounded-lg text-left text-[15px] font-semibold text-ink"><Clock3 className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" /><span className="truncate">{r.pickup.displayName} to {r.destination.displayName}</span></button></li>)}</ul> : null}
    </>
  );
}

export default function RideMateHomePage() {
  const navigate = useNavigate();
  const user = useContext(AuthContext)?.user;
  const phone = useMedia(PHONE);
  const { flags, counts } = useRide();
  const { loading, data, error, reload } = useLoad(load);
  const { here } = useHere();
  const places = useSavedPlaces(Boolean(user));
  const [vehicle, setVehicle] = useState('any');
  const [search, setSearch] = useState(() => startingSearch({ pickup: here }));
  useEffect(() => { if (here) setSearch((s) => (s.pickup ? s : { ...s, pickup: here })); }, [here]);
  const [problem, setProblem] = useState('');
  const [recent] = useState(() => getRecentSearches(user?.id));

  const open = Boolean(flags?.public_rides_enabled);
  const { verification, bookings = [], requests = [], invites = [] } = data ?? {};
  const profile = verification?.profile;
  const joined = Boolean(profile?.membership_status);
  const active = Boolean(verification?.badges?.member);
  const closed = ['suspended', 'deactivated'].includes(profile?.membership_status);
  const live = bookings.filter((b) => isLiveBooking(b.status)).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.departure_at < b.departure_at ? -1 : 1));
  const moving = live.find((b) => ORDER[b.status] < 2);
  const coming = live.filter((b) => b !== moving); // the ride on the way is in the dark bar at the top
  const past = bookings.filter((b) => !isLiveBooking(b.status)).slice(0, 2);
  const waiting = requests.filter((q) => requestStatus(q) === 'OPEN');
  const name = profile?.display_name?.split(' ')[0];
  const go = (s) => {
    const wrong = searchProblem(s);
    setProblem(wrong);
    if (!wrong) navigate(`${P}/find`, { state: { ...s, vehicle } });
  };

  if (loading) return <Skeleton n={3} className="h-44" />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const verify = !joined ? (
    <Card title="Join RideMate first" text="It takes a few minutes. After that you send your photo and one ID."><Button to={`${P}/join`}>Join RideMate</Button></Card>
  ) : active || closed ? null : <Card title="Finish your verification" text="You can book your first ride when all of it is approved."><RideChecklist steps={memberSteps(verification)} /></Card>;
  return (
    <>
      <h1 className="rm-h1 mb-5">{name ? `Hello, ${name}` : 'Welcome to RideMate'}</h1>
      {moving ? <Link to={`${P}/trip/${moving.id}`} className="press mb-4 flex min-h-[64px] items-center gap-3 on-dark live-banner rounded-2xl px-4 py-3"><span aria-hidden="true" className="live-dot shrink-0 text-emerald-400" /><span className="min-w-0 flex-1"><span className="block truncate font-bold">{moving.status === 'IN_PROGRESS' ? `On the way to ${moving.drop_name}` : 'Your driver is at the pickup'}</span><span className="block truncate text-sm text-slate-300">{moving.other?.name}, {moving.vehicle}</span></span><span className="shrink-0 text-sm font-bold text-glow">Live map</span></Link> : null}
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {open ? (
            <section aria-label="Plan a ride" className="rm-card p-3.5 sm:p-5">
              <RideSearchForm value={search} onChange={setSearch} onSubmit={() => go(search)} error={problem} vehicle={vehicle} onVehicle={setVehicle}
                second={phone ? <Button variant="secondary" to={`${P}/offer`} state={{ pickup: search.pickup, destination: search.destination }} className="!min-h-[52px] !px-3">Offer a ride</Button> : null} />
              <div className="mt-3 space-y-2 empty:hidden"><RideAgain places={places} recent={recent} onPlace={(p) => go({ ...search, pickup: search.pickup ?? here, destination: toLocation(p) })} onRoute={(r) => go({ ...search, ...r })} /></div>
            </section>
          ) : flags ? (
            <section className="rm-card flex gap-4 p-5 sm:p-6">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink text-white"><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
              <div><h2 className="rm-h2">Search opens with your state</h2><p className="mt-1 text-sm text-slate-700">We are finishing the safety and legal checks. {active ? 'You are verified, so you can ride from the first day. Save the places you travel to often.' : 'Finish your verification now and you can ride from the first day.'}</p><div className="mt-4"><Button variant="secondary" small to={active ? `${P}/account` : joined ? `${P}/verification` : `${P}/join`}>{active ? 'Save my places' : joined ? 'Continue verification' : 'Join RideMate'}</Button></div></div>
            </section>
          ) : <Skeleton n={1} className="h-72" />}
          <nav aria-label="Shortcuts" className="quick-row">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="quick-pick"><span className="quick-icon"><l.icon className="h-[22px] w-[22px]" aria-hidden="true" />{counts[l.count] ? <span className="tab-count">{counts[l.count]}<span className="sr-only"> new</span></span> : null}</span>{l.label}</Link>)}
          </nav>
          {phone ? verify : null}
          {profile?.membership_status === 'suspended' ? <Notice tone="red" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
          {counts.unpaid ? <Notice tone="amber" title={counts.unpaid === 1 ? 'One ride is not paid yet' : `${counts.unpaid} rides are not paid yet`} action={<Button small to={`${P}/payments`}>Open payments</Button>}>{counts.booking_paused ? 'You can book a paid seat again as soon as you have paid. Is an amount wrong? Question that booking on its page.' : 'Please pay your share, so that the driver gets the fuel cost back.'}</Notice> : null}
          {counts.booking_requests ? <Link to={`${P}/rides?tab=requests`} className="press flex min-h-[60px] items-center gap-3 rounded-2xl bg-orange-50 px-4 py-3 ring-1 ring-inset ring-orange-200"><Inbox className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span className="min-w-0 flex-1 text-[15px] font-bold text-ink">{counts.booking_requests === 1 ? 'Someone asks for a seat in your ride' : `${counts.booking_requests} people ask for a seat in your rides`}</span><span className="text-sm font-bold text-action-700">Answer</span></Link> : null}
          {coming.length ? (
            <section aria-labelledby="upcoming">
              <div className="mb-3 flex items-center justify-between"><h2 id="upcoming" className="rm-h2">Your next trips</h2><Link to="/customer/bookings?service=RideMate" className="more-link">All trips</Link></div>
              <ul className={`cards-row ${coming.length === 1 ? 'is-one' : ''}`}>{coming.slice(0, 4).map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul>
            </section>
          ) : null}
          {waiting.length ? (
            <section aria-labelledby="requests"><h2 id="requests" className="rm-h2 mb-3">Your ride requests</h2><ul className="space-y-4">{waiting.slice(0, 2).map((q) => <li key={q.id}><RideRequestCard request={q} invites={invites.filter((v) => v.request_id === q.id)} onChange={reload} /></li>)}</ul></section>
          ) : null}
          {open && active ? <RideNear id="nearby" title="Rides starting near you" what="rides of the next two days that start" button="Show rides near me" none="No ride starts here in the next two days." fetcher={getNearbyRides}>{(r) => <li key={r.ride_id}><RideCard ride={r} /></li>}</RideNear> : null}
        </div>
        <div className="space-y-6 lg:col-span-4">
          {phone ? null : verify}
          <section className="ride-promo"><div className="min-w-0 flex-1"><h2 className="rm-h2">Driving somewhere?</h2><p className="mt-1 text-sm text-slate-700">Take somebody along on a journey you make anyway. You share the cost, it is no income.</p><Button small variant="dark" to={`${P}/offer`} className="mt-4">Offer a ride</Button></div><Vehicle type="car" className="h-auto w-28 shrink-0 self-end max-[359px]:hidden lg:hidden xl:block" /></section>
          {past.length ? <section aria-labelledby="recent"><div className="mb-3 flex items-center justify-between"><h2 id="recent" className="rm-h2">Recent rides</h2><Link to="/customer/bookings?service=RideMate&show=completed" className="more-link">All</Link></div><ul className="space-y-3">{past.map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul></section> : null}
        </div>
      </div>
    </>
  );
}
