import { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BadgePercent, Briefcase, ChevronRight, Clock3, GraduationCap, Home, LifeBuoy, MapPin, TrainFront } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import Vehicle from '../../components/art/Vehicles';
import CustomerAnnouncement from '../../components/announcements/CustomerAnnouncement';
import SiteNotice from '../../components/common/SiteNotice';
import GoSearch, { ServiceRow } from '../../components/home/GoSearch';
import JourneyCards from '../../components/home/JourneyCards';
import CampaignBanner from '../../components/offers/CampaignBanner';
import { useSavedPlaces } from '../../components/ridemate/RideSavedPlaces';
import { useLoad } from '../../components/ridemate/ui';
import useHere from '../../components/ridemate/useHere';
import { AuthContext } from '../../context/AuthContext';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getOffers } from '../../services/couponService';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { toLocation } from '../../services/ridePlaceService';
import { getMyTrips } from '../../services/tripService';
import { offerDay, offerTitle } from '../../utils/offers';
import { getRecentRoutes } from '../../utils/places';
import { getRecentSearches } from '../../utils/rideSearch';
import { supportLink } from '../../utils/support';

const P = '/customer/ridemate';
const load = async () => {
  const [trips, offers] = await Promise.all([getMyTrips(), getOffers().catch(() => ({}))]);
  return { data: trips.data && { ...trips.data, offers: (offers.data ?? []).filter((o) => !o.problem) }, error: trips.error };
};
const greeting = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date())); return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'; };
const PLACE_ICON = { home: Home, college: GraduationCap, work: Briefcase };

// Places the customer keeps and ways they looked for before. One touch fills the form.
function Again({ userId }) {
  const places = useSavedPlaces(Boolean(userId) && isRideMateEnabled());
  const { here } = useHere();
  const [recent] = useState(() => [
    ...(isRideMateEnabled() ? getRecentSearches(userId).slice(0, 2).map((r) => ({ key: `r${r.pickup.latitude}${r.destination.longitude}`, from: r.pickup.displayName, to: r.destination.displayName, what: 'Ride', link: `${P}/find`, state: { pickup: r.pickup, destination: r.destination } })) : []),
    ...getRecentRoutes(userId).slice(0, 3).map((r) => ({ key: `${r.type}${r.from}${r.to}`, from: r.from, to: r.to, what: r.type, link: '/customer/bookings/new', state: { serviceType: r.type.toLowerCase(), origin: r.from, destination: r.to } })),
  ].slice(0, 4));
  if (!places?.length && !recent.length) return null;
  return (
    <section aria-labelledby="again">
      <h2 id="again" className="home-h2 mb-3">Go again</h2>
      {places?.length ? <ul aria-label="Saved places" className="rm-scroll -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">{places.map((p) => { const Icon = PLACE_ICON[p.label.toLowerCase()] ?? MapPin; return <li key={p.id}><Link to={`${P}/find`} state={{ pickup: here, destination: toLocation(p) }} title={p.name} className="rm-chip press whitespace-nowrap"><Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />{p.label}</Link></li>; })}</ul> : null}
      {recent.length ? <ul aria-label="Recent searches" className="divide-y divide-slate-100">{recent.map((r) => (
        <li key={r.key}><Link to={r.link} state={r.state} className="press flex min-h-[56px] items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><Clock3 className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{r.from} to {r.to}</span><span className="block text-[13px] text-slate-500">{r.what}</span></span><ArrowUpRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" /></Link></li>))}</ul> : null}
    </section>
  );
}

const RideMateCard = () => (
  <section aria-labelledby="ridemate-card" className="ride-promo">
    <div className="min-w-0 flex-1"><h2 id="ridemate-card" className="text-lg font-extrabold leading-snug tracking-tight text-ink">Same way? Share the ride.</h2><p className="mt-1 text-sm text-slate-700">Go with a verified member and split the fuel. Nobody earns from it.</p>
      <div className="mt-4 flex flex-wrap gap-2"><Link to={`${P}/find`} className="rm-btn rm-btn-small rm-btn-dark">Find a ride</Link><Link to={`${P}/offer`} className="rm-btn rm-btn-small rm-btn-secondary">Offer a ride</Link></div></div>
    <Vehicle type="bike" className="h-auto w-28 shrink-0 self-end max-[359px]:hidden sm:w-32" />
  </section>
);

export default function CustomerDashboardPage() {
  useDocumentTitle('Home');
  const user = useContext(AuthContext)?.user;
  const { settings } = useAgencySettings();
  const { loading, data, error, reload } = useLoad(load);
  const name = user?.user_metadata?.full_name?.trim().split(' ')[0];
  const offers = data?.offers ?? [];
  return (
    <>
      <div className="home-top on-dark">
        <div className="home-top-in">
          <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-white md:text-[32px]">{greeting()}{name ? `, ${name}` : ''}</h1>
          <div className="mt-3 md:mt-5"><GoSearch /></div>
        </div>
      </div>
      <div className="home-services"><ServiceRow /></div>
      <div className="home-grid">
        <div className="min-w-0 space-y-7">
          <SiteNotice inline />
          <CustomerAnnouncement />
          {loading && !data ? <div role="status" aria-label="Loading your trips" className="skeleton h-40 rounded-2xl" /> : !data ? <ErrorState message={error} onRetry={reload} /> : <JourneyCards trips={data.trips} />}
          <Again userId={user?.id} />
        </div>
        <div className="min-w-0 space-y-7">
          {isRideMateEnabled() ? <RideMateCard /> : null}
          <CampaignBanner />
          {offers.length ? (
            <section aria-labelledby="offers"><div className="mb-3 flex items-center justify-between"><h2 id="offers" className="home-h2">Offers for you</h2><Link to="/customer/offers" className="more-link">See all</Link></div>
              <ul className="cards-row is-small">{offers.slice(0, 5).map((o) => <li key={o.code}><Link to="/customer/offers" className="offer-mini press"><BadgePercent className="h-5 w-5 text-action-700" aria-hidden="true" /><span className="mt-2 block font-bold leading-snug text-ink">{offerTitle(o)}</span><span className="mt-1 block text-[13px] text-slate-500">Until {offerDay(o.ends_at)}</span></Link></li>)}</ul></section>
          ) : null}
          <ul className="list-card">
            <li><Link to="/customer/live-train-status" className="list-row"><TrainFront className="h-5 w-5 text-slate-500" aria-hidden="true" /><span className="flex-1">Live train status</span><ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" /></Link></li>
            <li><a {...supportLink(settings)} className="list-row"><LifeBuoy className="h-5 w-5 text-slate-500" aria-hidden="true" /><span className="flex-1">Get help</span><ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" /></a></li>
          </ul>
        </div>
      </div>
    </>
  );
}
