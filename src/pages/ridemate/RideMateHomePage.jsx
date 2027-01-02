import { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Briefcase, CalendarClock, Clock3, GraduationCap, Home, Inbox, LifeBuoy, ListChecks, Map, MapPin, Megaphone, ReceiptIndianRupee, Route } from 'lucide-react';
import Photo from '../../components/look/Photo';
import Scene from '../../components/look/Scene';
import { AuthContext } from '../../context/AuthContext';
import useMedia, { PHONE } from '../../hooks/useMedia';
import PopularRoutes from '../../components/ridemate/PopularRoutes';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideCard from '../../components/ridemate/RideCard';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideConsole from '../../components/ridemate/RideConsole';
import RideNear from '../../components/ridemate/RideNear';
import RidePass from '../../components/ridemate/RidePass';
import RideRequestCard, { requestStatus } from '../../components/ridemate/RideRequestCard';
import { useSavedPlaces } from '../../components/ridemate/RideSavedPlaces';
import { useSavedRoutes } from '../../components/ridemate/RideSavedRoutes';
import useHere from '../../components/ridemate/useHere';
import { searchProblem } from '../../components/ridemate/RideSearchForm';
import RoleSwitch from '../../components/ridemate/RoleSwitch';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Card, Failed, Notice, Skeleton, useLoad } from '../../components/ridemate/ui';
import { toLocation } from '../../services/ridePlaceService';
import { getMyRideBookings } from '../../services/rideBookingService';
import { getMyRideVerification } from '../../services/rideMemberService';
import { getMyPassengerRideRequests, getMyRideInvites, getNearbyRides, getPopularRideRoutes } from '../../services/rideService';
import { formatClock, isLiveBooking, isTwoWheeler } from '../../utils/rideFormat';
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
  { to: `${P}/request`, icon: Megaphone, label: 'Request a ride', count: 'invites', tone: 'sun' }, { to: `${P}/rides`, icon: ListChecks, label: 'My rides', tone: 'sky' },
  { to: `${P}/payments`, icon: ReceiptIndianRupee, label: 'Payments', tone: 'leaf' }, { to: `${P}/safety`, icon: LifeBuoy, label: 'Safety', tone: 'dusk' },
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
      {list.length ? <div role="group" aria-label="Saved places" className="rm-scroll -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 md:mx-0 md:px-0">{list}</div> : null}
      {recent.length ? <ul aria-label="Recent searches" className="v-recent">{recent.slice(0, 3).map((r) => <li key={`${r.pickup.latitude}${r.destination.longitude}`}><button type="button" onClick={() => onRoute({ pickup: r.pickup, destination: r.destination })}><span aria-hidden="true" className="v-round"><Clock3 className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1 truncate">{r.pickup.displayName} to {r.destination.displayName}</span><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /></button></li>)}</ul> : null}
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
  const [routes, setRoutes] = useState([]);
  useEffect(() => { let on = true; getPopularRideRoutes().then((r) => { if (on) setRoutes(r); }).catch(() => {}); return () => { on = false; }; }, []);
  const [recent] = useState(() => getRecentSearches(user?.id));

  const open = Boolean(flags?.public_rides_enabled);
  const { verification, bookings = [], requests = [], invites = [] } = data ?? {};
  const profile = verification?.profile;
  const joined = Boolean(profile?.membership_status);
  const active = Boolean(verification?.badges?.member);
  const closed = ['suspended', 'deactivated'].includes(profile?.membership_status);
  const live = bookings.filter((b) => isLiveBooking(b.status)).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.departure_at < b.departure_at ? -1 : 1));
  const moving = live.find((b) => ORDER[b.status] < 2);
  const coming = live.filter((b) => b !== moving); // the ride on the way is at the top
  const past = bookings.filter((b) => !isLiveBooking(b.status)).slice(0, 2);
  const waiting = requests.filter((q) => requestStatus(q) === 'OPEN');
  const name = profile?.display_name?.split(' ')[0];
  const go = (s) => {
    const wrong = searchProblem(s);
    setProblem(wrong);
    if (!wrong) navigate(`${P}/find`, { state: { ...s, vehicle } });
  };

  const scene = (children) => <Scene master short={Boolean(moving)}><div className="v-hello">{children}</div></Scene>;
  if (loading) return <>{scene(<h1 className="v-h1">Going your way?</h1>)}<div className="v-lift"><div className="v-panel"><Skeleton n={2} className="h-28" /></div></div></>;
  if (!data) return <>{scene(<h1 className="v-h1">Going your way?</h1>)}<div className="v-lift"><Failed message={error} onRetry={reload} /></div></>;
  const verify = !joined ? (
    <Card title="Join RideMate first" text="It takes a few minutes. After that you send your photo and one ID."><Button to={`${P}/join`}>Join RideMate</Button></Card>
  ) : active || closed ? null : <Card title="Finish your verification" text="You can book your first ride when all of it is approved."><RideChecklist steps={memberSteps(verification)} /></Card>;
  const again = <RideAgain places={places} recent={recent} onPlace={(p) => go({ ...search, pickup: search.pickup ?? here, destination: toLocation(p) })} onRoute={(r) => go({ ...search, ...r })} />;
  return (
    <>
      {scene(<><h1 className="v-h1"><span className="v-hi">{name ? `Hello, ${name}` : 'Welcome to RideMate'}</span> Going your way?</h1></>)}
      <div className="v-lift">
        {moving ? (
          <Link to={`${P}/trip/${moving.id}`} className="v-live on-dark press">
            <span className="v-live-art" aria-hidden="true"><Photo type={isTwoWheeler(moving.vehicle_type) ? 'bike' : 'car'} eager /></span>
            <span className="min-w-0 flex-1"><span className="v-live-tag"><span aria-hidden="true" className="live-dot text-emerald-400" />{moving.status === 'IN_PROGRESS' ? 'On the way' : 'Driver has arrived'}</span><span className="v-live-to">{moving.status === 'IN_PROGRESS' ? moving.drop_name : moving.pickup_name}</span><span className="block truncate text-[13px] text-slate-300">{moving.status === 'IN_PROGRESS' && moving.estimated_arrival_at ? `Arrives about ${formatClock(moving.estimated_arrival_at)}, ` : ''}{moving.other?.name}{moving.status !== 'IN_PROGRESS' && moving.registration ? `, ${moving.registration}` : ''}</span></span>
            <span className="v-live-go"><Map className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" /><span className="sr-only">Live map</span></span>
          </Link>
        ) : null}
        {error ? <Failed message={error} onRetry={reload} /> : null}
        {open ? (
          <section aria-label="Plan a ride" className="v-plan">
            {phone ? <RoleSwitch role="passenger" className="v-role" /> : null}
            <RideConsole value={search} onChange={setSearch} onSubmit={() => go(search)} error={problem} vehicle={vehicle} onVehicle={setVehicle} />
          </section>
        ) : flags ? (
          <section className="v-plan">
            {phone ? <RoleSwitch role="passenger" className="v-role" /> : null}
            <div className="v-panel flex gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink text-white"><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
              <div><h2 className="v-h2">Search opens with your state</h2><p className="mt-1 text-sm text-slate-700">We are finishing the safety and legal checks. {active ? 'You are verified, so you can ride from the first day. Save the places you travel to often.' : 'Finish your verification now and you can ride from the first day.'}</p><div className="mt-4"><Button variant="secondary" small to={active ? `${P}/account` : joined ? `${P}/verification` : `${P}/join`}>{active ? 'Save my places' : joined ? 'Continue verification' : 'Join RideMate'}</Button></div></div>
            </div>
          </section>
        ) : <Skeleton n={1} className="h-72" />}
      </div>
      <div className="v-page">
        <div className="min-w-0 space-y-7">
          <nav aria-label="Shortcuts" className="v-quick">
            {LINKS.map((l) => <Link key={l.to} to={l.to} className="press"><span className={`v-quick-icon is-${l.tone}`}><l.icon className="h-[22px] w-[22px]" aria-hidden="true" />{counts[l.count] ? <span className="tab-count">{counts[l.count]}<span className="sr-only"> new</span></span> : null}</span>{l.label}</Link>)}
          </nav>
          {open && (recent.length || places?.length) ? <section aria-label="Go again" className="space-y-2">{again}</section> : open ? again : null}
          {phone ? verify : null}
          {profile?.membership_status === 'suspended' ? <Notice tone="red" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
          {counts.unpaid ? <Notice tone="amber" title={counts.unpaid === 1 ? 'One ride is not paid yet' : `${counts.unpaid} rides are not paid yet`} action={<Button small to={`${P}/payments`}>Open payments</Button>}>{counts.booking_paused ? 'You can book a paid seat again as soon as you have paid. Is an amount wrong? Question that booking on its page.' : 'Please pay your share, so that the driver gets the fuel cost back.'}</Notice> : null}
          {counts.booking_requests ? <Link to={`${P}/rides?tab=requests`} className="v-ask press"><span aria-hidden="true" className="v-round"><Inbox className="h-5 w-5" /></span><span className="min-w-0 flex-1">{counts.booking_requests === 1 ? 'Someone asks for a seat in your ride' : `${counts.booking_requests} people ask for a seat in your rides`}</span><span className="v-more">Answer</span></Link> : null}
          {coming.length ? (
            <section aria-labelledby="upcoming">
              <div className="v-head"><h2 id="upcoming" className="v-h2">{coming.length === 1 ? 'Your next trip' : 'Your next trips'}</h2><Link to="/customer/bookings?service=RideMate" className="more-link">All trips</Link></div>
              <ul className={`cards-row ${coming.length === 1 ? 'is-one' : ''}`}>{coming.slice(0, 4).map((b) => <li key={b.id}><RidePass booking={b} /></li>)}</ul>
            </section>
          ) : null}
          {open ? <PopularRoutes routes={routes} onPick={(way) => go({ ...search, ...way })} /> : null}
          {waiting.length ? (
            <section aria-labelledby="requests"><h2 id="requests" className="v-h2 mb-3">Your ride requests</h2><ul className="space-y-4">{waiting.slice(0, 2).map((q) => <li key={q.id}><RideRequestCard request={q} invites={invites.filter((v) => v.request_id === q.id)} onChange={reload} /></li>)}</ul></section>
          ) : null}
          {open && active ? <RideNear id="nearby" title="Rides starting near you" what="rides of the next two days that start" button="Show rides near me" none="No ride starts here in the next two days." fetcher={getNearbyRides}>{(r) => <li key={r.ride_id}><RideCard ride={r} /></li>}</RideNear> : null}
        </div>
        <div className="min-w-0 space-y-7">
          {phone ? null : verify}
          <section aria-labelledby="driving" className="v-drive on-dark"><div className="relative z-10 max-w-[60%]"><h2 id="driving" className="v-drive-title">Driving somewhere?</h2><p className="mt-2 text-sm leading-snug text-slate-300">Take somebody along and share the cost. It is no income.</p><Button small to={`${P}/offer`} state={{ pickup: search.pickup, destination: search.destination }} className="mt-4">Offer a ride</Button></div><Photo type="car" /></section>
          {past.length ? <section aria-labelledby="recent"><div className="v-head"><h2 id="recent" className="v-h2">Recent rides</h2><Link to="/customer/bookings?service=RideMate&show=completed" className="more-link">All</Link></div><ul className="space-y-3">{past.map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul></section> : null}
        </div>
      </div>
    </>
  );
}
