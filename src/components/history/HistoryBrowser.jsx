import ReceiptHistory from './ReceiptHistory';
import PaymentHistory from '../payment/PaymentHistory';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { historyPageSize, loadHistory } from '../../services/historyService';
import { getConfirmedTicketSignedUrl } from '../../services/ticketService';
import { formatCurrency, formatDate, formatIndiaDateTime, getBookingStatusMeta } from '../../utils/formatters';
import StatusBadge from '../common/StatusBadge';

const customerTabs = [['bookings', 'Booking history'], ['payments', 'Payment history'], ['completed', 'Completed journeys'],
  ['cancelled', 'Cancelled bookings'], ['tickets', 'Tickets'], ['receipts', 'Receipts']];
const adminTabs = [['bookings', 'All bookings'], ['payments', 'Razorpay transactions'], ['completed', 'Completed bookings'],
  ['failed', 'Failed payments'], ['cancelled', 'Cancelled bookings'], ['tickets', 'Ticket issuance'], ['receipts', 'Receipt history'], ['activity', 'My admin activity']];
const bookingStatuses = ['request_submitted', 'under_review', 'quotation_sent', 'quotation_rejected', 'payment_pending',
  'receipt_submitted', 'payment_verification', 'payment_rejected', 'payment_verified', 'booking_in_progress', 'confirmed', 'cancelled', 'refunded'];
const paymentStatuses = ['submitted', 'under_verification', 'verified', 'rejected'];
const readable = s => String(s || 'Unavailable').replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
const emptyFilters = { search: '', customer: '', from: '', to: '', status: '', paymentStatus: '', travelType: '', assigned: '', sort: 'newest' };

function BookingBadge({ status }) {
  const meta = getBookingStatusMeta(status);
  return <StatusBadge label={meta.label} variant={meta.variant} />;
}
async function downloadTicket(id) {
  const { url, error } = await getConfirmedTicketSignedUrl(id);
  if (!url) { toast.error(error || 'Unable to download ticket.'); return; }
  window.open(url, '_blank', 'noopener,noreferrer');
}
function Details({ row, admin, category }) {
  return <div className="space-y-2 text-sm">
    <dl className="grid gap-2 sm:grid-cols-2">
      <div><dt className="text-slate-500">Journey date</dt><dd>{formatDate(row.journeyDate) || 'Unavailable'}</dd></div>
      <div><dt className="text-slate-500">Passengers</dt><dd>{row.passengers ?? 'Unavailable'}</dd></div>
      {admin && <><div><dt className="text-slate-500">Customer</dt><dd>{row.customerName || 'Unavailable'}</dd></div>
        <div><dt className="text-slate-500">Responsible admin</dt><dd>{row.adminName}</dd></div>
        <div><dt className="text-slate-500">Created</dt><dd>{formatIndiaDateTime(row.createdAt)} IST</dd></div>
        <div><dt className="text-slate-500">Updated</dt><dd>{formatIndiaDateTime(row.updatedAt)} IST</dd></div></>}
      {row.paymentStatus && <><div><dt className="text-slate-500">Amount</dt><dd>{formatCurrency(row.amount, row.currency)}</dd></div>
        <div><dt className="text-slate-500">Payment status</dt><dd>{readable(row.paymentStatus)}</dd></div>
        {admin && row.transaction && <div><dt className="text-slate-500">Transaction reference</dt><dd className="break-all">{row.transaction}</dd></div>}</>}
      {row.ticketNumber && <div><dt className="text-slate-500">Ticket number</dt><dd>{row.ticketNumber}</dd></div>}
    </dl>
    <div className="flex flex-wrap gap-2">
      <Link className="btn-secondary" to={(admin ? '/admin' : '/customer') + '/bookings/' + row.bookingId}>View booking</Link>
      {!admin && category === 'tickets' && <button type="button" className="btn-secondary" onClick={() => downloadTicket(row.id)}>
        <Download className="h-4 w-4" /> Download ticket</button>}
    </div>
  </div>;
}
export default function HistoryBrowser({ admin = false }) {
  const tabs = admin ? adminTabs : customerTabs;
  const [searchParams] = useSearchParams();
  const [category, setCategory] = useState(() => tabs.some(([key]) => key === searchParams.get('category')) ? searchParams.get('category') : 'bookings');
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (category === 'payments' || category === 'failed' || category === 'receipts') return;
    let active = true;
    setLoading(true); setError('');
    loadHistory({ ...filters, admin, category, page }).then(result => {
      if (!active) return;
      setRows(result.rows || []); setTotal(result.total || 0); setError(result.error || ''); setLoading(false);
    });
    return () => { active = false; };
  }, [admin, category, filters, page, revision]);
  function field(name, value) { setDraft(prev => ({ ...prev, [name]: value })); }
  function apply(e) {
    e.preventDefault();
    setFilters({ ...draft }); setPage(1);
  }
  function selectCategory(value) {
    setCategory(value); setPage(1); setDraft(emptyFilters); setFilters(emptyFilters);
  }
  const pages = Math.max(1, Math.ceil(total / historyPageSize));
  const isPayment = ['payments', 'failed'].includes(category);
  const activity = category === 'activity';
  if (category === 'receipts') return <ReceiptHistory admin={admin} onBack={() => selectCategory('bookings')} />;
  if (category === 'payments' || category === 'failed') return <div className="space-y-4"><button className="btn-secondary" onClick={() => selectCategory('bookings')}>Back to history</button><PaymentHistory admin={admin} initialStatus={category === 'failed' ? 'failed' : ''} /></div>;
  return <div className="animate-page-fade space-y-5">
    <header><h1 className="text-3xl font-bold text-ink">{admin ? 'Admin history' : 'Travel history'}</h1>
      <p className="mt-1 text-sm text-slate-600">{admin ? 'Review records within your assigned booking access.' : 'Find your bookings, payments and issued tickets.'}</p></header>
    <nav aria-label="History categories" className="flex flex-wrap gap-2">
      {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={category === key}
        className={category === key ? 'btn-brand' : 'btn-secondary'} onClick={() => selectCategory(key)}>{label}</button>)}
    </nav>
    <form className="card-surface space-y-3 p-4 sm:p-5" onSubmit={apply}>
      <h2 className="font-semibold text-slate-900">Filter records</h2>
      <div className={`a-filter grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${admin ? 'is-all' : ''}`}>
        {!activity && <><label><span className="field-label">{admin ? 'Booking reference' : 'Reference or destination'}</span>
          <input className="field-input" value={draft.search} onChange={e => field('search', e.target.value)} /></label>
          {admin && <label><span className="field-label">Customer name</span><input className="field-input" value={draft.customer}
            onChange={e => field('customer', e.target.value)} /></label>}
          <label><span className="field-label">Booking status</span><select className="field-input" value={draft.status} onChange={e => field('status', e.target.value)}>
            <option value="">All statuses</option>{bookingStatuses.map(s => <option key={s} value={s}>{getBookingStatusMeta(s).label}</option>)}</select></label>
          <label><span className="field-label">Travel type</span><select className="field-input" value={draft.travelType} onChange={e => field('travelType', e.target.value)}>
            <option value="">All types</option>{['train', 'flight', 'bus'].map(s => <option key={s} value={s}>{readable(s)}</option>)}</select></label>
          {admin && isPayment && <label><span className="field-label">Payment status</span><select className="field-input" value={draft.paymentStatus}
            onChange={e => field('paymentStatus', e.target.value)}><option value="">All payment statuses</option>
            {paymentStatuses.map(s => <option key={s} value={s}>{readable(s)}</option>)}</select></label>}
          {admin && <label><span className="field-label">Assigned admin</span><select className="field-input" value={draft.assigned}
            onChange={e => field('assigned', e.target.value)}><option value="">All accessible</option>
            <option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option></select></label>}</>}
        {admin && !activity && <label><span className="field-label">Sort</span><select className="field-input" value={draft.sort}
          onChange={e => field('sort', e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>}
        <label><span className="field-label">From date</span><input className="field-input" type="date" value={draft.from}
          onChange={e => field('from', e.target.value)} /></label>
        <label><span className="field-label">To date</span><input className="field-input" type="date" min={draft.from || undefined} value={draft.to}
          onChange={e => field('to', e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2"><button className="btn-primary">Apply filters</button>
        <button className="btn-secondary" type="button" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Clear</button></div>
    </form>
    {loading && <p role="status" className="text-sm text-slate-600">Loading history…</p>}
    {!loading && error && <div role="alert" className="space-y-2 text-red-800"><p>{error}</p>
      <button className="btn-secondary" onClick={() => setRevision(v => v + 1)}>Try again</button></div>}
    {!loading && !error && !rows.length && <p className="card-surface p-5 text-sm text-slate-600">No records match these filters.</p>}
    {!loading && !error && rows.length > 0 && (activity
      ? <ul className="card-surface divide-y divide-slate-200 px-4">{rows.map((r, i) => <li key={i} className="py-3 text-sm">
        <strong>{readable(r.action)}</strong><p className="text-slate-600">{readable(r.table_name)} · {formatIndiaDateTime(r.created_at)} IST</p></li>)}</ul>
      : admin
        ? <div className="card-surface overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr>{['Booking', 'Customer', 'Journey', 'Status', 'Details'].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-200">{rows.map(r => <tr key={r.id} className="align-top">
            <td className="p-3 font-medium">{r.reference}</td><td className="p-3">{r.customerName || 'Unavailable'}</td>
            <td className="p-3">{r.source} → {r.destination}<p className="text-slate-500">{formatDate(r.journeyDate)}</p></td>
            <td className="p-3"><BookingBadge status={r.status} />{r.paymentStatus && <p className="mt-1">{readable(r.paymentStatus)}</p>}</td>
            <td className="min-w-44 p-3"><details><summary className="fold font-medium text-brand-800">View details</summary>
              <div className="mt-2"><Details row={r} admin category={category} /></div></details></td>
          </tr>)}</tbody></table></div>
        : <div className="space-y-3">{rows.map(r => <article key={r.id} className="card-surface motion-enter space-y-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold text-slate-900">{r.source} → {r.destination}</h2>
            <p className="text-sm text-slate-600">{r.reference} · {formatDate(r.journeyDate)} · {readable(r.travelType)}</p></div>
            <BookingBadge status={r.status} /></div>
          {r.paymentStatus && <p className="text-sm">{formatCurrency(r.amount, r.currency)} · {readable(r.paymentStatus)}</p>}
          <details><summary className="fold text-sm font-medium text-brand-800">More details</summary>
            <div className="mt-3"><Details row={r} category={category} /></div></details>
        </article>)}</div>)}
    {!loading && !error && total > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>Page {page} of {pages} · {total} records</span><div className="flex gap-2">
        <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-4 w-4" /> Previous</button>
        <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
      </div></div>}
  </div>;
}
