import { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BadgePercent, Briefcase, ChevronRight, Clock3, GraduationCap, Home, LifeBuoy, MapPin, TrainFront } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import Photo from '../../components/look/Photo';
import Scene from '../../components/look/Scene';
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
      <h2 id="again" className="v-h2 mb-3">Go again</h2>
      {places?.length ? <ul aria-label="Saved places" className="rm-scroll -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">{places.map((p) => { const Icon = PLACE_ICON[p.label.toLowerCase()] ?? MapPin; return <li key={p.id}><Link to={`${P}/find`} state={{ pickup: here, destination: toLocation(p) }} title={p.name} className="rm-chip press whitespace-nowrap"><Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />{p.label}</Link></li>; })}</ul> : null}
      {recent.length ? <ul aria-label="Recent searches" className="v-recent">{recent.map((r) => (
        <li key={r.key}><Link to={r.link} state={r.state}><span aria-hidden="true" className="v-round"><Clock3 className="h-[18px] w-[18px]" /></span><span className="min-w-0 flex-1 truncate">{r.from} to {r.to}</span><span className="text-[13px] font-medium text-slate-500">{r.what}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /></Link></li>))}</ul> : null}
    </section>
  );
}

const RideMateCard = () => (
  <section aria-labelledby="ridemate-card" className="v-share">
    <div className="relative z-10"><h2 id="ridemate-card" className="v-drive-title">Same way?<br />Share the ride.</h2><p className="mt-2 max-w-[15rem] text-sm leading-snug">Go with a verified member and split the fuel. Nobody earns from it.</p>
      <div className="mt-5 flex flex-wrap gap-2"><Link to={`${P}/find`} className="rm-btn rm-btn-small v-btn-ink">Find a ride</Link><Link to={`${P}/offer`} className="rm-btn rm-btn-small v-btn-line">Offer a ride</Link></div></div>
    <Photo type="bike" />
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
      <Scene master art="travel"><div className="v-hello"><h1 className="v-h1"><span className="v-hi">{greeting()}{name ? `, ${name}` : ''}</span> Where to<br />next?</h1></div></Scene>
      <div className="v-lift"><div className="v-panel v-start"><GoSearch /><ServiceRow /></div></div>
      <div className="v-page">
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
            <section aria-labelledby="offers"><div className="v-head"><h2 id="offers" className="v-h2">Offers for you</h2><Link to="/customer/offers" className="more-link">See all</Link></div>
              <ul className="v-stubs">{offers.slice(0, 4).map((o) => <li key={o.code}><Link to="/customer/offers" className="v-stub press"><span aria-hidden="true" className="v-stub-mark"><BadgePercent className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block truncate font-bold text-ink">{offerTitle(o)}</span><span className="block text-[13px] text-slate-600">Until {offerDay(o.ends_at)}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /></Link></li>)}</ul></section>
          ) : null}
          <ul className="v-duo">
            <li><Link to="/customer/live-train-status" className="press"><span aria-hidden="true" className="v-quick-icon is-sky"><TrainFront className="h-[22px] w-[22px]" /></span>Live train status</Link></li>
            <li><a {...supportLink(settings)} className="press"><span aria-hidden="true" className="v-quick-icon is-leaf"><LifeBuoy className="h-[22px] w-[22px]" /></span>Get help</a></li>
          </ul>
        </div>
      </div>
    </>
  );
}
