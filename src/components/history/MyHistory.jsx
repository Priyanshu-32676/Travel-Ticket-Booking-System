import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowRight, Bus, Download, Plane, TrainFront } from 'lucide-react';
import PageTop from '../look/PageTop';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import ListTools, { Facts, FoldRow, Pages } from '../common/ListTools';
import StatusBadge from '../common/StatusBadge';
import MyPayments from '../payment/MyPayments';
import ReceiptHistory from './ReceiptHistory';
import { historyPageSize, loadHistory } from '../../services/historyService';
import { getConfirmedTicketSignedUrl } from '../../services/ticketService';
import { formatCurrency, formatDate, getBookingStatusMeta } from '../../utils/formatters';

const KINDS = [['bookings', 'Booking history'], ['completed', 'Completed journeys'], ['cancelled', 'Cancelled bookings'], ['tickets', 'Tickets'], ['payments', 'Payment history'], ['receipts', 'Receipts']];
const NONE = { search: '', customer: '', from: '', to: '', status: '', paymentStatus: '', travelType: '', assigned: '', sort: 'newest' };
const STATUS = ['request_submitted', 'under_review', 'quotation_sent', 'quotation_rejected', 'payment_pending', 'payment_verified', 'booking_in_progress', 'confirmed', 'cancelled', 'refunded'];
const FIELDS = [
  { name: 'travelType', label: 'Travel type', options: [['', 'All'], ['train', 'Train'], ['flight', 'Flight'], ['bus', 'Bus']] },
  { name: 'status', label: 'Booking status', options: [['', 'All'], ...STATUS.map((s) => [s, getBookingStatusMeta(s).label])] },
  { name: 'from', label: 'From date', type: 'date' }, { name: 'to', label: 'To date', type: 'date' },
];
const ICON = { train: TrainFront, flight: Plane, bus: Bus };
const readable = (s) => String(s || 'Unavailable').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

async function downloadTicket(id) {
  const { url, error } = await getConfirmedTicketSignedUrl(id);
  if (url) window.open(url, '_blank', 'noopener,noreferrer'); else toast.error(error || 'Unable to download ticket.');
}

function List({ category }) {
  const [filters, setFilters] = useState(NONE);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setResult(null);
    loadHistory({ ...filters, admin: false, category, page }).then((r) => { if (live) setResult(r); });
    return () => { live = false; };
  }, [category, filters, page, round]);
  const change = (next) => { setFilters(next); setPage(1); };
  const rows = result?.rows ?? [];
  return (
    <>
      <ListTools label="Search your history" placeholder="Reference or destination" values={filters} none={NONE} fields={FIELDS} onApply={change} />
      {!result ? <div role="status" aria-label="Loading your history" className="skeleton h-56 rounded-2xl" />
        : result.error ? <ErrorState message={result.error} onRetry={() => setRound((n) => n + 1)} />
          : !rows.length ? <EmptyState art="train" title="Nothing here yet" description="No records match. Your ticket bookings appear here once you send a request." />
            : <ul className="list-card">{rows.map((r) => (
              <li key={r.id}>
                <FoldRow icon={ICON[String(r.travelType).toLowerCase()] ?? TrainFront} title={`${r.source} to ${r.destination}`} text={`${formatDate(r.journeyDate)}, ${r.reference}`} side={r.paymentStatus ? formatCurrency(r.amount, r.currency) : null}
                  badge={<StatusBadge label={getBookingStatusMeta(r.status).label} variant={getBookingStatusMeta(r.status).variant} />}>
                  <Facts rows={[['Passengers', r.passengers ?? 'Unavailable'], r.paymentStatus ? ['Payment', readable(r.paymentStatus)] : null, r.ticketNumber ? ['Ticket number', r.ticketNumber] : null]} />
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link className="trip-tool" to={`/customer/bookings/${r.bookingId}`}>View booking<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                    {category === 'tickets' ? <button type="button" className="trip-tool" onClick={() => downloadTicket(r.id)}><Download className="h-4 w-4" aria-hidden="true" />Download ticket</button> : null}
                  </div>
                </FoldRow>
              </li>
            ))}</ul>}
      <Pages label="History pages" page={page} pages={Math.ceil((result?.total || 0) / historyPageSize)} onChange={setPage} />
    </>
  );
}

// Everything the customer ever booked, paid and received, one kind at a time.
export default function MyHistory() {
  const [params, setParams] = useSearchParams();
  const category = KINDS.some(([k]) => k === params.get('category')) ? params.get('category') : 'bookings';
  return (
    <div className="space-y-4">
      <PageTop title="Travel history" photo="train" />
      <div role="group" aria-label="History categories" className="scroll-row">{KINDS.map(([k, t]) => <button key={k} type="button" aria-pressed={category === k} onClick={() => setParams(k === 'bookings' ? {} : { category: k }, { replace: true })} className="chip">{t}</button>)}</div>
      {category === 'payments' ? <MyPayments heading={false} /> : category === 'receipts' ? <ReceiptHistory /> : <List key={category} category={category} />}
    </div>
  );
}
