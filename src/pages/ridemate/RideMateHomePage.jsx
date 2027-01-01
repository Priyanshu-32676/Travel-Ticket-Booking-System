import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgePercent, ReceiptIndianRupee, CalendarClock, History, LifeBuoy, Megaphone, MessageSquareText, Search, ShieldCheck, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import useMedia, { PHONE } from '../../hooks/useMedia';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideCard from '../../components/ridemate/RideCard';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideHomeTop from '../../components/ridemate/RideHomeTop';
import RideNear from '../../components/ridemate/RideNear';
import RideRequestCard, { requestStatus } from '../../components/ridemate/RideRequestCard';
import RideSavedRoutes from '../../components/ridemate/RideSavedRoutes';
import RideSearchForm, { searchProblem } from '../../components/ridemate/RideSearchForm';
import { useRide } from '../../components/ridemate/rideContext';
import { Avatar, Button, Card, Failed, Notice, Skeleton, useLoad } from '../../components/ridemate/ui';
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
  { to: `${P}/payments`, icon: ReceiptIndianRupee, label: 'Payments' }, { to: '/customer/offers', icon: BadgePercent, label: 'Offers' },
];

export default function RideMateHomePage() {
  const navigate = useNavigate();
  const user = useContext(AuthContext)?.user;
  const phone = useMedia(PHONE);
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
  const moving = live.find((b) => ORDER[b.status] < 2);
  // On a phone the ride on the way is in the dark bar at the top, not a second time here.
  const coming = phone ? live.filter((b) => b !== moving) : live;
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
      <div className="mb-1 flex items-center justify-between gap-3 sm:mb-5"><h1 className="rm-h1">{name ? `Hello, ${name}` : 'Welcome to RideMate'}</h1>{phone ? <Link to={`${P}/account`} className="press rounded-full"><Avatar name={profile?.display_name} /><span className="sr-only">Your profile</span></Link> : null}</div>
      {phone && moving ? <Link to={`${P}/trip/${moving.id}`} className="press mb-2 flex min-h-[60px] items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-white"><span aria-hidden="true" className="live-dot shrink-0 text-emerald-400" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{moving.status === 'IN_PROGRESS' ? `On the way to ${moving.drop_name}` : 'Your driver is at the pickup'}</span><span className="block truncate text-sm text-slate-300">{moving.other?.name}, {moving.vehicle}</span></span><span className="shrink-0 text-sm font-semibold text-glow">Live map</span></Link> : null}
      {phone && open ? <div className="mb-6"><RideHomeTop /></div> : null}
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {profile?.membership_status === 'suspended' ? <Notice tone="red" className="mb-5" title="Your membership is suspended">{profile.suspension_reason || 'Please contact us.'}</Notice> : null}
      {counts.unpaid ? <Notice tone="amber" className="mb-5" title={counts.unpaid === 1 ? 'One ride is not paid yet' : `${counts.unpaid} rides are not paid yet`} action={<Button small to={`${P}/payments`}>Open payments</Button>}>{counts.booking_paused ? 'You can book a paid seat again as soon as you have paid. Is an amount wrong? Question that booking on its page.' : 'Please pay your share, so that the driver gets the fuel cost back.'}</Notice> : null}
      {counts.booking_requests ? <Notice tone="blue" className="mb-5" title={counts.booking_requests === 1 ? 'Someone asks for a seat in your ride' : `${counts.booking_requests} people ask for a seat in your rides`} action={<Button small variant="dark" to={`${P}/rides?tab=requests`}>Answer</Button>} /> : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {coming.length ? (
            <section aria-labelledby="upcoming">
              <div className="mb-3 flex items-center justify-between"><h2 id="upcoming" className="rm-h2">{ORDER[coming[0].status] < 2 ? 'Happening now' : 'Your next trips'}</h2>{live.length > 3 ? <Button variant="quiet" small to={`${P}/rides?tab=booked`}>All {live.length}</Button> : null}</div>
              <ul className="space-y-4">{coming.slice(0, 3).map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul>
            </section>
          ) : null}
          {open && phone ? null : open ? (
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
          {open && active ? <RideNear id="nearby" title="Rides starting near you" what="rides of the next two days that start" button="Show rides near me" none="No ride starts here in the next two days." fetcher={getNearbyRides}>{(r) => <li key={r.ride_id}><RideCard ride={r} /></li>}</RideNear> : null}
          {past.length ? <section aria-labelledby="recent"><div className="mb-3 flex items-center justify-between"><h2 id="recent" className="rm-h2">Recent rides</h2><Button variant="quiet" small to={`${P}/rides?tab=history`}>All</Button></div><ul className="space-y-4">{past.map((b) => <li key={b.id}><RideBookingCard booking={b} /></li>)}</ul></section> : null}
        </div>
        <div className="space-y-6 lg:col-span-4">
          {verify}
          <nav aria-label="Shortcuts" className="rm-card hidden sm:grid grid-cols-2 gap-px overflow-hidden bg-slate-200/70">
            {LINKS.map((l) => <Button key={l.to} variant="quiet" to={l.to} className="!min-h-[84px] !flex-col !rounded-none bg-white !px-3 hover:!bg-slate-50"><l.icon className="h-5 w-5 text-slate-600" aria-hidden="true" /><span>{l.label}{counts[l.count] ? <span className="ml-1.5 rounded-full bg-action-700 px-1.5 text-xs text-white">{counts[l.count]}</span> : null}</span></Button>)}
          </nav>
        </div>
      </div>
    </>
  );
}
