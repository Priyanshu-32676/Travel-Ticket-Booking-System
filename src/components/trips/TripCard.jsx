import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowRight, Bus, Car, ChevronDown, Clock, Download, LifeBuoy, Motorbike, Plane, ReceiptIndianRupee, TrainFront } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import { getReceiptUrl } from '../../services/digitalReceiptService';
import { getConfirmedTicketSignedUrl } from '../../services/ticketService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { formatClock } from '../../utils/rideFormat';
import { supportLink, timeLeft } from '../../utils/support';

export const TRIP_ICON = { train: TrainFront, flight: Plane, bus: Bus, bike: Motorbike, car: Car };
const NAME = { train: 'Train', flight: 'Flight', bus: 'Bus', bike: 'Bike pooling', car: 'Car pooling' };
const nameOf = (t) => (t.kind === 'Offered' ? 'Ride you offer' : NAME[t.service] ?? t.kind);
const short = (t) => (t.kind === 'Offered' ? 'You drive' : t.service === 'car' ? 'Car' : t.service === 'bike' ? 'Bike' : nameOf(t));
export const nextStep = (t) => (t.live ? 'Track ride' : t.need === 'quotation' ? 'View quotation' : t.need === 'pay' ? 'Pay now' : t.need === 'answer' ? 'Answer requests' : 'View details');

async function open(get) {
  const { url, error } = await get();
  if (url) window.open(url, '_blank', 'noopener,noreferrer'); else toast.error(error || 'This file cannot be opened right now.');
}
const part = (date, options) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { ...options, timeZone: 'Asia/Kolkata' });

// One journey on the line of days: when, where and its state at a glance. A tap opens the rest; what has to be done now is a button that is always there.
export default function TripCard({ trip: t, settings }) {
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const id = useId();
  const Icon = TRIP_ICON[t.service] ?? TrainFront;
  const load = (what, get) => async () => { setBusy(what); await open(get); setBusy(''); };
  const left = t.validUntil ? timeLeft(t.validUntil) : '';
  const facts = [
    ['Date', `${formatDate(t.date)}${t.at ? `, ${formatClock(t.at)}` : ''}`], [t.seats ? 'Seats taken' : t.kind === 'RideMate' ? 'Seats' : 'Passengers', t.seats ?? t.people],
    t.amount != null ? [t.paid ? 'Paid' : 'Price', formatCurrency(t.amount, t.currency)] : null, t.pnr ? [t.kind === 'Train' ? 'PNR / ticket' : 'PNR', t.pnr] : null, ['Reference', t.reference],
  ].filter(Boolean);
  return (
    <div className="trip-row">
      <div className="trip-day" aria-hidden="true"><span className="text-[11px] font-semibold text-slate-500">{part(t.date, { weekday: 'short' })}</span><span className="text-xl font-extrabold leading-none text-ink">{part(t.date, { day: 'numeric' })}</span><span className="text-[11px] font-bold uppercase text-slate-600">{part(t.date, { month: 'short' })}</span></div>
      <article className={`trip ${t.live ? 'is-live' : ''}`} aria-label={`${nameOf(t)}, ${t.from} to ${t.to}`}>
        <button type="button" aria-expanded={more} aria-controls={id} onClick={() => setMore((m) => !m)} className="trip-head">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-slate-600"><Icon className="h-4 w-4 shrink-0 text-action-700" aria-hidden="true" /><span className="truncate">{short(t)}{t.at ? `, ${formatClock(t.at)}` : ''}</span></span>
            <span className="shrink-0"><StatusBadge label={t.status.label} variant={t.status.variant} /></span>
          </span>
          <span className="mt-2.5 flex items-end gap-2">
            <span className="journey-way min-w-0 flex-1"><span className="line-clamp-2 break-words">{t.from}</span><span className="sr-only"> to </span><span className="line-clamp-2 break-words">{t.to}</span></span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100"><ChevronDown className={`h-4 w-4 text-ink transition-transform duration-200 ${more ? 'rotate-180' : ''}`} aria-hidden="true" /><span className="sr-only">{more ? 'Less' : 'More'}</span></span>
          </span>
        </button>
        <div id={id} className={`trip-more ${more ? 'is-open' : ''}`} inert={more ? undefined : ''}><div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-dashed border-slate-200 px-4 py-3.5 text-sm sm:grid-cols-3">
            {facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-600">{k}</dt><dd className="break-words font-semibold tabular-nums text-ink">{v}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-2 px-4 pb-4">
            {t.need || t.live ? null : <Link to={t.link} className="trip-tool">{t.kind === 'Offered' ? 'Manage ride' : 'View details'}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
            {t.ticketId ? <button type="button" disabled={busy === 'ticket'} onClick={load('ticket', () => getConfirmedTicketSignedUrl(t.ticketId))} className="trip-tool"><Download className="h-4 w-4" aria-hidden="true" />Ticket</button> : null}
            {t.receiptId ? <button type="button" disabled={busy === 'receipt'} onClick={load('receipt', () => getReceiptUrl(t.receiptId, true))} className="trip-tool"><ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" />Receipt</button> : null}
            <a {...supportLink(settings, t.reference)} className="trip-tool" aria-label={`Get help with ${t.reference}`}><LifeBuoy className="h-4 w-4" aria-hidden="true" />Help</a>
          </div>
        </div></div>
        {t.need || t.live ? (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="min-w-0 text-sm">{t.amount != null ? <span className="block text-base font-extrabold tabular-nums text-ink">{formatCurrency(t.amount, t.currency)}</span> : null}
              {left ? <span className="flex items-center gap-1 text-[13px] font-medium text-amber-900"><Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span>Price valid: {left}</span></span> : t.live ? <span className="flex items-center gap-2 font-semibold text-emerald-700"><span aria-hidden="true" className="live-dot" />On the way now</span> : t.need === 'answer' ? <span className="text-slate-600">Someone asks for a seat</span> : null}</p>
            <Link to={t.live ? t.track : t.link} className="btn-primary min-h-[44px] shrink-0 px-4 py-2">{nextStep(t)}</Link>
          </div>
        ) : null}
      </article>
    </div>
  );
}
export const TripsLoading = ({ n = 3 }) => <div role="status" aria-label="Loading your trips" className="space-y-4">{Array.from({ length: n }, (_, i) => <div key={i} className="trip-row"><div className="skeleton h-14 w-10 rounded-xl" /><div className="skeleton h-32 rounded-2xl" /></div>)}</div>;
