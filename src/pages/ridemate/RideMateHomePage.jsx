import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, History, LifeBuoy, LocateFixed, Megaphone, MessageSquareText, Search, ShieldCheck, Star } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideCard from '../../components/ridemate/RideCard';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideRequestCard, { requestStatus } from '../../components/ridemate/RideRequestCard';
import RideSavedRoutes from '../../components/ridemate/RideSavedRoutes';
import RideSearchForm, { searchProblem } from '../../components/ridemate/RideSearchForm';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Card, Failed, Notice, Skeleton, useLoad } from '../../components/ridemate/ui';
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
const ORDER = { IN_PROGRESS: 0, DRIVER_ARRIVED: 1, CONFIRMED: 2, REQUESTED: 3 };
const LINKS = [
  { to: `${P}/messages`, icon: MessageSquareText, label: 'Messages', count: 'messages' }, { to: `${P}/request`, icon: Megaphone, label: 'My requests', count: 'invites' },
  { to: `${P}/rides?tab=history`, icon: History, label: 'Ride history' }, { to: `${P}/safety`, icon: LifeBuoy, label: 'Safety Centre' }, { to: `${P}/account`, icon: Star, label: 'Saved places' }, { to: `${P}/verification`, icon: ShieldCheck, label: 'Verification' },
];

function Nearby() {
  const [state, setState] = useState({ step: 'ask', rides: [], error: '' });
  function find() {
    if (!navigator.geolocation) { setState({ step: 'ask', rides: [], error: 'This device does not share its location.' }); return; }
    setState({ step: 'loading', rides: [], error: '' });
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const { data, error } = await getNearbyRides(coords.latitude, coords.longitude);
      setState({ step: error ? 'ask' : 'done', rides: data, error: error || '' });
    }, () => setState({ step: 'ask', rides: [], error: 'We could not read your location. Allow it in your browser, or search by address.' }), { timeout: 15000, maximumAge: 300000 });
  }
  return (
    <section aria-labelledby="nearby">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 id="nearby" className="rm-h2">Rides starting near you</h2>{state.step === 'done' ? <button type="button" onClick={find} className="rm-link text-sm">Refresh</button> : null}</div>
      {state.step === 'loading' ? <Skeleton n={2} className="h-40" /> : state.step === 'done' ? (
        state.rides.length ? <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">{state.rides.map((r) => <li key={r.ride_id}><RideCard ride={r} /></li>)}</ul> : <p className="rm-card p-5 text-sm text-slate-700">No ride starts within 10 km in the next two days.</p>
      ) : (
        <div className="rm-card flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-slate-700"><p className="max-w-md">See rides within 10 km in the next two days. Your position is used once and not saved.</p><Button variant="secondary" small icon={LocateFixed} onClick={find}>Show rides near me</Button>{state.error ? <p role="alert" className="w-full text-rose-700">{state.error}</p> : null}</div>
      )}
    </section>
  );
}

export default function RideMateHomePage() {
  const navigate = useNavigate();
  const user = useContext(AuthContext)?.user;
  const { flags, counts } = useRide();
  const { loading, data, error, reload } = useLoad(load);
  const [search, setSearch] = useState(() => startingSearch());
  const [problem, setProblem] = useState('');
  const [recent] = useState(() => getRecentSearches(user?.id));

  const open = Boolean(flags?.public_rides_enabled);
  const { verification, bookings = [], requests = [], invites = [] } = data ?? {};
  const profile = verification?.profile;
  const joined = Boolean(profile?.membership_status);
  const active = Boolean(verification?.badges?.member);
  const closed = ['suspended', 'deactivated'].includes(profile?.membership_status);
  const live = bookings.filter((b) => isLiveBooking(b.status)).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.departure_at < b.departure_at ? -1 : 1));
  const past = bookings.filter((b) => !isLiveBooking(b.status)).slice(0, 2);
  const waiting = requests.filter((q) => requestStatus(q) === 'OPEN');
  const name = profile?.display_name?.split(' ')[0];
  const go = (s) => {
    const wrong = searchProblem(s);
    setProblem(wrong);
    if (!wrong) navigate(`${P}/find`, { state: s });
  };

  if (loading) return <Skeleton n={3} className="h-44" />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const verify = !joined ? (
    <Card title="Join RideMate first" text="It takes a few minutes. After that you send your photo and one ID."><Button to={`${P}/join`}>Join RideMate</Button></Card>
  ) : active || closed ? null : <Card title="Finish your verification" text="You can book your first ride when all of it is approved."><RideChecklist steps={memberSteps(verification)} /></Card>;
  return (
    <>
      <h1 className="rm-h1 mb-5">{name ? `Hello, ${name}` : 'Welcome to RideMate'}</h1>
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {profile?.membership_status === 'suspended' ? <Notice tone="red" className="mb-5" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {live.length ? (
            <section aria-labelledby="upcoming">
              <div className="mb-3 flex items-center justify-between"><h2 id="upcoming" className="rm-h2">{ORDER[live[0].status] < 2 ? 'Happening now' : 'Your next trips'}</h2>{live.length > 3 ? <Button variant="quiet" small to={`${P}/rides?tab=booked`}>All {live.length}</Button> : null}</div>
              <ul className="space-y-4">{live.slice(0, 3).map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul>
            </section>
          ) : null}
          {open ? (
            <Card title="Where are you going?" action={<Button variant="quiet" small icon={Megaphone} to={`${P}/request`}>Request a ride</Button>}>
              <div className="mb-3 empty:hidden"><RideSavedRoutes signedIn={Boolean(user)} onPick={(r) => go({ ...search, pickup: r.from, destination: r.to })} /></div>
              <RideSearchForm value={search} onChange={setSearch} onSubmit={() => go(search)} error={problem} submitLabel="Search" />
              {recent.length ? (
                <div className="mt-4 border-t border-slate-100 pt-3"><h3 className="text-sm font-semibold text-slate-600">Recent searches</h3>
                  <ul>{recent.map((r) => <li key={`${r.pickup.latitude}${r.destination.longitude}`}><button type="button" onClick={() => go({ ...startingSearch(), pickup: r.pickup, destination: r.destination })} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg text-left text-sm text-ink hover:text-action-700"><Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><span className="truncate">{r.pickup.displayName} to {r.destination.displayName}</span></button></li>)}</ul>
                </div>
              ) : null}
            </Card>
          ) : flags ? (
            <section className="rm-card flex gap-4 p-5 sm:p-6">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink text-white"><CalendarClock className="h-6 w-6" aria-hidden="true" /></span>
              <div><h2 className="rm-h2">Search opens with your state</h2><p className="mt-1 text-sm text-slate-700">We are finishing the safety and legal checks. {active ? 'You are verified, so you can ride from the first day. Save the places you travel to often.' : 'Finish your verification now and you can ride from the first day.'}</p><div className="mt-4"><Button variant="secondary" small to={active ? `${P}/account` : joined ? `${P}/verification` : `${P}/join`}>{active ? 'Save my places' : joined ? 'Continue verification' : 'Join RideMate'}</Button></div></div>
            </section>
          ) : <Skeleton n={1} className="h-44" />}
          {waiting.length ? (
            <section aria-labelledby="requests"><h2 id="requests" className="rm-h2 mb-3">Your ride requests</h2><ul className="space-y-4">{waiting.slice(0, 2).map((q) => <li key={q.id}><RideRequestCard request={q} invites={invites.filter((v) => v.request_id === q.id)} onChange={reload} /></li>)}</ul></section>
          ) : null}
          {open && active ? <Nearby /> : null}
          {past.length ? <section aria-labelledby="recent"><div className="mb-3 flex items-center justify-between"><h2 id="recent" className="rm-h2">Recent rides</h2><Button variant="quiet" small to={`${P}/rides?tab=history`}>All</Button></div><ul className="space-y-4">{past.map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul></section> : null}
        </div>
        <div className="space-y-6 lg:col-span-4">
          {verify}
          <nav aria-label="Shortcuts" className="rm-card grid grid-cols-2 gap-px overflow-hidden bg-slate-200/70">
            {LINKS.map((l) => <Button key={l.to} variant="quiet" to={l.to} className="!min-h-[84px] !flex-col !rounded-none bg-white !px-3 hover:!bg-slate-50"><l.icon className="h-5 w-5 text-slate-600" aria-hidden="true" /><span>{l.label}{counts[l.count] ? <span className="ml-1.5 rounded-full bg-action-700 px-1.5 text-xs text-white">{counts[l.count]}</span> : null}</span></Button>)}
          </nav>
        </div>
      </div>
    </>
  );
}
