import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bike, Bus, Car, Clock, Download, LifeBuoy, Plane, ReceiptIndianRupee, TrainFront } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import { getReceiptUrl } from '../../services/digitalReceiptService';
import { getConfirmedTicketSignedUrl } from '../../services/ticketService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { formatClock } from '../../utils/rideFormat';
import { supportLink, timeLeft } from '../../utils/support';

export const TRIP_ICON = { train: TrainFront, flight: Plane, bus: Bus, bike: Bike, car: Car };
const NAME = { train: 'Train', flight: 'Flight', bus: 'Bus', bike: 'Bike pooling', car: 'Car pooling' };
export const nextStep = (t) => (t.live ? 'Track ride' : t.need === 'quotation' ? 'View quotation' : t.need === 'pay' ? 'Pay now' : 'View details');

async function open(get) {
  const { url, error } = await get();
  if (url) window.open(url, '_blank', 'noopener,noreferrer'); else toast.error(error || 'This file cannot be opened right now.');
}

// One journey as a ticket: the route, the state, and what can be done from here.
export default function TripCard({ trip: t, settings }) {
  const [busy, setBusy] = useState('');
  const Icon = TRIP_ICON[t.service] ?? TrainFront;
  const load = (what, get) => async () => { setBusy(what); await open(get); setBusy(''); };
  const small = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-ink disabled:opacity-60';
  return (
    <article className="trip" aria-label={`${NAME[t.service] ?? t.kind}, ${t.from} to ${t.to}`}>
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-600"><Icon className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span className="truncate">{NAME[t.service] ?? t.kind}</span></p>
          <StatusBadge label={t.status.label} variant={t.status.variant} />
        </div>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
          <p className="line-clamp-2 break-words font-display text-[15px] font-bold leading-tight text-ink sm:text-lg">{t.from}</p>
          <span className="trip-way"><span className="sr-only">to</span><Icon className="h-4 w-4" aria-hidden="true" /></span>
          <p className="line-clamp-2 break-words text-right font-display text-[15px] font-bold leading-tight text-ink sm:text-lg">{t.to}</p>
        </div>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <div><dt className="text-xs text-slate-600">Date</dt><dd className="font-semibold text-ink">{formatDate(t.date)}{t.at ? `, ${formatClock(t.at)}` : ''}</dd></div>
          <div><dt className="text-xs text-slate-600">{t.kind === 'RideMate' ? 'Seats' : 'Passengers'}</dt><dd className="font-semibold text-ink">{t.people}</dd></div>
          {t.amount != null ? <div><dt className="text-xs text-slate-600">{t.paid ? 'Paid' : 'Price'}</dt><dd className="font-semibold tabular-nums text-ink">{formatCurrency(t.amount, t.currency)}</dd></div> : null}
          {t.pnr ? <div><dt className="text-xs text-slate-600">{t.kind === 'Train' ? 'PNR / ticket' : 'PNR'}</dt><dd className="font-semibold text-ink">{t.pnr}</dd></div> : null}
        </dl>
        {t.validUntil && timeLeft(t.validUntil) ? <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-amber-900"><Clock className="h-4 w-4" aria-hidden="true" />Price valid: {timeLeft(t.validUntil)}</p> : null}
      </div>
      <div className="trip-foot flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
        <p className="text-xs text-slate-600"><span className="sr-only">Reference </span>{t.reference}</p>
        <div className="-mr-1 flex flex-wrap max-sm:w-full items-center justify-end gap-1">
          {t.ticketId ? <button type="button" disabled={busy === 'ticket'} onClick={load('ticket', () => getConfirmedTicketSignedUrl(t.ticketId))} className={small}><Download className="h-4 w-4" aria-hidden="true" />Ticket</button> : null}
          {t.receiptId ? <button type="button" disabled={busy === 'receipt'} onClick={load('receipt', () => getReceiptUrl(t.receiptId, true))} className={small}><ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" />Receipt</button> : null}
          <a {...supportLink(settings, t.reference)} className={small} aria-label={`Get help with ${t.reference}`}><LifeBuoy className="h-4 w-4" aria-hidden="true" />Help</a>
          <Link to={t.link} className={t.need ? 'btn-primary px-4 py-2' : 'btn-secondary min-h-[44px] px-4 py-2'}>{nextStep(t)}</Link>
        </div>
      </div>
    </article>
  );
}
export const TripsLoading = ({ n = 3 }) => <div role="status" aria-label="Loading your trips" className="grid gap-4 xl:grid-cols-2">{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton h-52 rounded-2xl" />)}</div>;
