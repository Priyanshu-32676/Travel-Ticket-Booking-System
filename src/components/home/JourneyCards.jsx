import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import Photo from '../look/Photo';
import { TRIP_ICON, nextStep } from '../trips/TripCard';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { formatClock } from '../../utils/rideFormat';
import { timeLeft } from '../../utils/support';

const head = (t) => (t.live ? 'On the way now' : t.need === 'quotation' ? 'Your price is ready' : t.need === 'pay' ? 'Payment is open' : t.need === 'answer' ? 'Someone asks for a seat' : t.kind === 'Offered' ? 'You offer this ride' : t.status.label);
const part = (date, options) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { ...options, timeZone: 'Asia/Kolkata' });
const When = ({ t }) => (t.validUntil && timeLeft(t.validUntil) ? <span className="inline-flex items-center gap-1 font-semibold text-amber-900"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{timeLeft(t.validUntil)}</span> : <>{formatDate(t.date)}{t.at ? `, ${formatClock(t.at)}` : ''}</>);
const Way = ({ t }) => <span className="v-legs"><span className="truncate">{t.from}</span><span className="sr-only"> to </span><span className="truncate">{t.to}</span></span>;

// What is going on or comes next: the first journey large, the others below it by day. First the ride on the road, or else what waits for an answer, or else the next journey.
export default function JourneyCards({ trips }) {
  const list = [...trips.filter((t) => t.live), ...trips.filter((t) => t.need && !t.live), ...trips.filter((t) => t.stage === 'upcoming' && !t.live && !t.need).sort((a, b) => a.date.localeCompare(b.date))].slice(0, 6);
  if (!list.length) return null;
  const [t, ...others] = list;
  const rest = others.sort((a, b) => a.date.localeCompare(b.date) || String(a.at ?? '').localeCompare(String(b.at ?? '')));
  return (
    <section aria-labelledby="journeys">
      <div className="v-head"><h2 id="journeys" className="v-h2">Your journeys</h2><Link to="/customer/bookings" className="more-link">All trips</Link></div>
      <Link to={t.live ? t.track : t.link} className={`v-next press ${t.live ? 'journey-card is-live on-dark' : ''}`}>
        <span className="relative z-10 block min-w-0">
          <span className="v-live-tag">{t.live ? <span aria-hidden="true" className="live-dot text-emerald-400" /> : null}{head(t)}</span>
          <Way t={t} />
          <span className="v-next-foot"><span className="v-more is-solid">{t.live ? 'Live map' : nextStep(t)}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>{t.amount != null && t.need ? <span className={`v-price ${t.live ? 'text-white' : ''}`}>{formatCurrency(t.amount, t.currency)}</span> : null}<span className={`text-[13px] font-medium ${t.live ? 'text-slate-300' : 'text-slate-600'}`}><When t={t} /></span></span>
        </span>
        <span aria-hidden="true" className="v-next-art"><Photo type={t.service} eager /></span>
      </Link>
      {rest.length ? <ul className="v-plan-list">{rest.map((r) => {
        const Icon = TRIP_ICON[r.service];
        return (
          <li key={r.kind + r.id}><Link to={r.link} className="v-row press">
            <span aria-hidden="true" className="v-date"><span>{part(r.date, { month: 'short' })}</span><b>{part(r.date, { day: 'numeric' })}</b></span>
            <span className="min-w-0 flex-1"><span className={`flex items-center gap-1.5 text-[13px] font-bold ${r.need ? 'text-action-700' : 'text-emerald-700'}`}><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{head(r)}</span></span><Way t={r} /><span className="sr-only">{formatDate(r.date)}</span></span>
            <span className="v-row-end">{r.amount != null && r.need ? <span className="v-price is-small">{formatCurrency(r.amount, r.currency)}</span> : r.at ? <span className="text-[13px] font-semibold text-slate-600">{formatClock(r.at)}</span> : null}<span className="v-more">{nextStep(r)}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span></span>
          </Link></li>
        );
      })}</ul> : null}
    </section>
  );
}
