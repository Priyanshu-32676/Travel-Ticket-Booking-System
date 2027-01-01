import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, Clock, History, LifeBuoy, PlusCircle, ReceiptIndianRupee, RotateCcw, ShieldCheck, Ticket, TrainFront, Users } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import { ServiceTiles } from '../../components/common/ServiceTiles';
import StatusBadge from '../../components/common/StatusBadge';
import CustomerAnnouncement from '../../components/announcements/CustomerAnnouncement';
import CampaignBanner from '../../components/offers/CampaignBanner';
import TripCard, { TRIP_ICON, TripsLoading, nextStep } from '../../components/trips/TripCard';
import { useLoad } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { getMyRideVerification } from '../../services/rideMemberService';
import { listNotifications } from '../../services/notificationService';
import { getOffers } from '../../services/couponService';
import { getSavedPassengers } from '../../services/savedPassengerService';
import { filterTrips, getMyTrips } from '../../services/tripService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { formatClock } from '../../utils/rideFormat';
import { supportLink, timeLeft } from '../../utils/support';

const load = async () => {
  const quiet = (p) => p.catch(() => ({}));
  const [trips, notes, people, offers, member] = await Promise.all([getMyTrips(), quiet(listNotifications()), quiet(getSavedPassengers()), quiet(getOffers()), isRideMateEnabled() ? quiet(getMyRideVerification()) : {}]);
  return { data: trips.data && { ...trips.data, unread: notes.unreadCount ?? 0, people: people.data ?? [], offers: (offers.data ?? []).filter((o) => !o.problem), member: member.data ?? null }, error: trips.error };
};
const greeting = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date())); return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'; };
const LINKS = [
  { to: '/customer/tickets', icon: Ticket, label: 'My tickets' }, { to: '/customer/payments', icon: ReceiptIndianRupee, label: 'Payments and receipts' }, { to: '/customer/refunds', icon: RotateCcw, label: 'Refunds' },
  { to: '/customer/live-train-status', icon: TrainFront, label: 'Live train status' }, { to: '/customer/history', icon: History, label: 'Travel history' },
];

function NextJourney({ trip: t }) {
  const Icon = TRIP_ICON[t.service];
  return (
    <article className="pass motion-enter [--pass-notch-top:#f5f7fb]">
      <div className="min-w-0 p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-3"><StatusBadge label={t.status.label} variant={t.status.variant} /><span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600"><Icon className="h-4 w-4 text-action-700" aria-hidden="true" />{t.kind}</span></div>
        <p className="mt-4 flex flex-wrap items-center gap-x-3 font-display text-2xl font-bold text-ink sm:text-3xl"><span className="break-words">{t.from}</span><ArrowRight className="h-5 w-5 shrink-0 text-action-700" aria-label="to" /><span className="break-words">{t.to}</span></p>
        <p className="mt-2 text-sm text-slate-600">{t.reference}</p>
      </div>
      <div className="pass-stub flex flex-col justify-between gap-5 p-5 pt-6 sm:p-7">
        <dl className="grid grid-cols-2 gap-4">
          <div><dt className="text-sm text-slate-600">Date</dt><dd className="mt-0.5 font-semibold text-ink">{formatDate(t.date)}{t.at ? <span className="block">{formatClock(t.at)}</span> : null}</dd></div>
          <div><dt className="text-sm text-slate-600">{t.pnr ? 'PNR / ticket' : t.kind === 'RideMate' ? 'Seats' : 'Passengers'}</dt><dd className="mt-0.5 break-words font-semibold text-ink">{t.pnr ?? t.people}</dd></div>
        </dl>
        <Link className="btn-primary" to={t.link}>{nextStep(t)}</Link>
      </div>
    </article>
  );
}

// What waits for the customer: a price to answer or something to pay.
function ToDo({ trips }) {
  if (!trips.length) return null;
  return (
    <section aria-labelledby="to-do" className="space-y-3">
      <h2 id="to-do" className="text-xl font-semibold text-ink">Waiting for you</h2>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {trips.slice(0, 4).map((t) => {
          const Icon = TRIP_ICON[t.service];
          return (
            <li key={t.kind + t.id} className="min-w-0"><Link to={t.link} className="card-surface h-full card-lift flex items-center gap-4 p-4">
              <span className="icon-tile shrink-0"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{t.need === 'quotation' ? 'Your price is ready' : 'Payment is open'}{t.amount != null ? `: ${formatCurrency(t.amount, t.currency)}` : ''}</span>
                <span className="block truncate text-sm text-slate-600">{t.from} to {t.to}, {formatDate(t.date)}</span>
                {t.validUntil ? <span className="mt-0.5 flex items-center gap-1 text-sm font-medium text-amber-900"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{timeLeft(t.validUntil)}</span> : null}</span>
              <ArrowRight className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" />
            </Link></li>
          );
        })}
      </ul>
    </section>
  );
}
const MEMBER = { active: ['Verified member', 'success'], suspended: ['Suspended', 'danger'], deactivated: ['Closed', 'neutral'] };

export default function CustomerDashboardPage() {
  useDocumentTitle('Dashboard');
  const user = useContext(AuthContext)?.user;
  const { settings } = useAgencySettings();
  const { loading, data, error, reload } = useLoad(load);
  const trips = data?.trips ?? [];
  const show = (stage) => filterTrips(trips, { stage });
  const upcoming = show('upcoming'); const recent = filterTrips(trips, {}).filter((t) => t.id !== upcoming[0]?.id).slice(0, 4);
  const need = trips.filter((t) => t.need); const name = user?.user_metadata?.full_name?.trim().split(' ')[0];
  const numbers = [['Upcoming', upcoming.length, '?show=upcoming'], ['In progress', show('open').length, '?show=open'], ['Completed', show('completed').length, '?show=completed'], ['Refund pending', show('refund').length, '?show=refund']];
  const profile = data?.member?.profile; const status = profile?.membership_status;
  const row = 'flex min-h-[48px] items-center gap-3 px-1 text-sm font-semibold text-ink hover:text-action-700';
  return (
    <div className="animate-page-fade space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-bold text-ink">{greeting()}{name ? `, ${name}` : ''}</h1>
          <p className="mt-1 min-h-[1.5rem] text-slate-600">{!data ? '' : need.length ? `${need.length === 1 ? 'One booking needs' : `${need.length} bookings need`} your answer.` : upcoming.length ? `Your next journey is on ${formatDate(upcoming[0].date)}.` : 'Where would you like to go?'}</p></div>
        <Link className="btn-primary max-sm:hidden" to="/customer/bookings/new"><PlusCircle className="h-4 w-4" aria-hidden="true" />Book a ticket</Link>
      </header>
      <CustomerAnnouncement />
      <section aria-labelledby="where-next" className="space-y-3"><h2 id="where-next" className="text-xl font-semibold text-ink">Where to next?</h2><ServiceTiles /></section>
      {loading && !data ? <TripsLoading n={2} /> : !data ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <ToDo trips={need} />
          {upcoming.length ? <section aria-labelledby="next" className="space-y-3"><h2 id="next" className="text-xl font-semibold text-ink">Next journey</h2><NextJourney trip={upcoming[0]} /></section> : null}
          <CampaignBanner />
          {trips.length ? (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Your trips in numbers">
              {numbers.map(([label, n, to]) => <li key={label}><Link to={`/customer/bookings${to}`} className="card-surface card-lift flex min-h-[72px] items-center justify-between gap-3 px-4"><span className="text-sm font-medium text-slate-700">{label}</span><span className="font-display text-2xl font-bold tabular-nums text-ink">{n}</span></Link></li>)}
            </ul>
          ) : null}
          <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-labelledby="recent" className="min-w-0 space-y-3">
              <div className="flex items-center justify-between"><h2 id="recent" className="text-xl font-semibold text-ink">Recent trips</h2>{trips.length ? <Link to="/customer/bookings" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-action-700 hover:underline">All trips</Link> : null}</div>
              {recent.length ? <ul className="space-y-4">{recent.map((t) => <li key={t.kind + t.id}><TripCard trip={t} settings={settings} /></li>)}</ul>
                : <p className="card-surface p-5 text-slate-600">{trips.length ? 'No other trips yet.' : 'Your trips appear here after your first request. You get a price first and pay only if you accept it.'}</p>}
            </section>
            <aside aria-label="Your account" className="space-y-4">
              <nav aria-label="Quick links" className="card-surface divide-y divide-slate-100 px-4 py-1 lg:hidden">
                <Link to="/customer/notifications" className={row}><Bell className="h-5 w-5 text-slate-600" aria-hidden="true" /><span className="flex-1">Notifications</span>{data.unread ? <span className="rounded-full bg-action-700 px-2 py-0.5 text-xs text-white">{data.unread} new</span> : null}</Link>
                {LINKS.map((l) => <Link key={l.to} to={l.to} className={row}><l.icon className="h-5 w-5 text-slate-600" aria-hidden="true" />{l.label}</Link>)}
              </nav>
              {data.offers.length ? <Link to="/customer/offers" className="coupon card-lift flex-row items-center justify-between gap-3 p-4"><span className="font-semibold text-ink">{data.offers.length === 1 ? 'One offer is open for you' : `${data.offers.length} offers are open for you`}</span><ArrowRight className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /></Link> : null}
              {isRideMateEnabled() ? <Link to={status ? '/customer/ridemate/verification' : '/customer/ridemate/join'} className="card-surface card-lift flex items-center gap-3 p-4"><ShieldCheck className="h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" /><span className="flex-1 text-sm font-semibold text-ink">RideMate</span>
                {data.member?.badges?.member ? <StatusBadge label="Verified member" variant="success" /> : status ? <StatusBadge label={MEMBER[status]?.[0] ?? 'Verification open'} variant={MEMBER[status]?.[1] ?? 'warning'} /> : <span className="text-sm font-semibold text-action-700">Join</span>}</Link> : null}
              <Link to="/customer/profile#passengers" className="card-surface card-lift flex items-center gap-3 p-4"><Users className="h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" /><span className="flex-1 text-sm font-semibold text-ink">Saved passengers</span><span className="text-sm text-slate-600">{data.people.length || 'None yet'}</span></Link>
              <a {...supportLink(settings)} className="card-surface card-lift flex items-center gap-3 p-4 text-sm font-semibold text-ink"><LifeBuoy className="h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" />Get help</a>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
