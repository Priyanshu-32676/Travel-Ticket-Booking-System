import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { TRIP_ICON, nextStep } from '../trips/TripCard';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { formatClock } from '../../utils/rideFormat';
import { timeLeft } from '../../utils/support';

const head = (t) => (t.live ? 'On the way now' : t.need === 'quotation' ? 'Your price is ready' : t.need === 'pay' ? 'Payment is open' : t.need === 'answer' ? 'Someone asks for a seat' : t.kind === 'Offered' ? 'You offer this ride' : t.status.label);

// What is going on or comes next, one card each, to be moved sideways on a phone: first the ride on the road, then what waits for an answer, then the next journeys.
export default function JourneyCards({ trips }) {
  const list = [...trips.filter((t) => t.live), ...trips.filter((t) => t.need && !t.live), ...trips.filter((t) => t.stage === 'upcoming' && !t.live && !t.need).sort((a, b) => a.date.localeCompare(b.date))].slice(0, 6);
  if (!list.length) return null;
  return (
    <section aria-labelledby="journeys">
      <div className="mb-3 flex items-center justify-between"><h2 id="journeys" className="home-h2">Your journeys</h2><Link to="/customer/bookings" className="more-link">All trips</Link></div>
      <ul className={`cards-row ${list.length === 1 ? 'is-one' : ''}`}>{list.map((t) => {
        const Icon = TRIP_ICON[t.service];
        return (
          <li key={t.kind + t.id}>
            <Link to={t.live ? t.track : t.link} className={`journey-card press ${t.live ? 'is-live on-dark' : ''}`}>
              <span className="flex items-center gap-2 text-[13px] font-bold"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${t.live ? 'bg-snow/10 text-glow' : 'bg-slate-100 text-ink'}`}><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>{t.live ? <span aria-hidden="true" className="live-dot text-emerald-400" /> : null}<span className={`truncate ${t.live ? 'text-white' : t.need ? 'text-action-700' : 'text-emerald-700'}`}>{head(t)}</span>
                {t.amount != null && t.need ? <span className={`ml-auto shrink-0 text-base font-extrabold tabular-nums ${t.live ? 'text-white' : 'text-ink'}`}>{formatCurrency(t.amount, t.currency)}</span> : null}</span>
              <span className="journey-way"><span className="block truncate">{t.from}</span><span className="sr-only"> to </span><span className="block truncate">{t.to}</span></span>
              <span className={`flex items-center justify-between gap-3 text-[13px] ${t.live ? 'text-slate-300' : 'text-slate-600'}`}>
                <span className="min-w-0 truncate">{t.validUntil && timeLeft(t.validUntil) ? <span className="inline-flex items-center gap-1 font-semibold text-amber-900"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{timeLeft(t.validUntil)}</span> : <>{formatDate(t.date)}{t.at ? `, ${formatClock(t.at)}` : ''}</>}</span>
                <span className={`inline-flex shrink-0 items-center gap-1 font-bold ${t.live ? 'text-glow' : 'text-ink'}`}>{t.live ? 'Live map' : nextStep(t)}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
              </span>
            </Link>
          </li>
        );
      })}</ul>
    </section>
  );
}
