import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Eye } from 'lucide-react';
import { loadPaymentHistory, PAYMENT_PAGE_SIZE } from '../../services/automatedPaymentService';
import { formatCurrency, formatIndiaDateTime } from '../../utils/formatters';
import { openReceipt } from './PaymentSuccess';

const initial = { search: '', status: '', from: '', to: '', sort: 'newest' };
const labels = { captured: 'Paid', authorized: 'Authorized', created: 'Created', failed: 'Failed',
  verified: 'Paid', submitted: 'Submitted', under_verification: 'Under verification', rejected: 'Rejected',
  partial: 'Partially refunded', refunded: 'Refunded', processing: 'Refund processing' };
const filters = [['', 'All statuses'], ['captured', 'Paid'], ['authorized', 'Authorized'], ['created', 'Created'],
  ['failed', 'Failed'], ['partial', 'Partially refunded'], ['refunded', 'Refunded'],
  ['refund_processing', 'Refund processing'], ['refund_failed', 'Refund failed']];
function PaymentTable({ rows }) {
  return <div className="card-surface overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-slate-50 text-slate-600"><tr>{['Date', 'Booking', 'Customer', 'Amount', 'Status', 'Details'].map(h => <th scope="col" key={h} className="p-3">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-200">{rows.map(row => <tr key={row.gateway_payment_id} className="align-top">
        <td className="whitespace-nowrap p-3">{formatIndiaDateTime(row.gateway_created_at)} IST</td>
        <td className="p-3"><span className="font-semibold">{row.booking_reference}</span><p className="text-slate-600">{row.source} → {row.destination}</p></td>
        <td className="p-3">{row.customer_name || 'Unavailable'}</td>
        <td className="whitespace-nowrap p-3 font-semibold">{formatCurrency(row.amount_paise / 100, row.currency)}</td>
        <td className="p-3">{labels[row.gateway_refund_state || row.gateway_status] || row.gateway_refund_state || row.gateway_status}</td>
        <td className="min-w-32 p-3"><details><summary className="cursor-pointer font-medium text-brand-800">View details</summary>
          <div className="mt-3"><PaymentRow row={row} admin /></div></details></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
function PaymentRow({ row, admin }) {
  const state = row.gateway_refund_state || row.gateway_status;
  return <article className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-semibold text-slate-900">{row.source} → {row.destination}</h3>
        <p className="text-sm text-slate-600">{row.booking_reference} · {row.travel_type}</p>
        {admin && <p className="text-sm text-slate-600">{row.customer_name || 'Customer'}</p>}</div>
      <span className={'rounded-full px-3 py-1 text-xs font-semibold ' + (state === 'captured' ? 'bg-emerald-50 text-emerald-800' :
        state === 'failed' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900')}>{labels[state] || state}</span>
    </div>
    {row.gateway_refund_last_state === 'failed' && <p className="text-sm text-red-800">A refund attempt failed.</p>}
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-slate-500">Amount</dt><dd className="font-semibold">{formatCurrency(row.amount_paise / 100, row.currency)}</dd></div>
      <div><dt className="text-slate-500">Date</dt><dd>{formatIndiaDateTime(row.gateway_created_at)} IST</dd></div>
      <div><dt className="text-slate-500">Method</dt><dd className="uppercase">{row.method || 'Unavailable'}</dd></div>
      <div><dt className="text-slate-500">Receipt</dt><dd>{row.receipt_number || 'Unavailable'}</dd></div>
      {admin && <><div><dt className="text-slate-500">Payment ID</dt><dd className="break-all">{row.gateway_payment_id}</dd></div>
        <div><dt className="text-slate-500">Order ID</dt><dd className="break-all">{row.order_id}</dd></div></>}
    </dl>
    <div className="flex flex-wrap gap-2">
      <Link className="btn-secondary" to={(admin ? '/admin' : '/customer') + '/bookings/' + row.booking_id}>View booking</Link>
      {row.generation_state === 'ready' && <>
        <button className="btn-secondary" onClick={() => openReceipt(row.receipt_id)}><Eye className="h-4 w-4" /> View receipt</button>
        <button className="btn-secondary" onClick={() => openReceipt(row.receipt_id, true)}><Download className="h-4 w-4" /> Download receipt</button>
      </>}
      {row.generation_state && row.generation_state !== 'ready' && <span className="text-sm text-slate-600">Receipt being prepared</span>}
    </div>
  </article>;
}
export default function PaymentHistory({ admin = false, initialStatus = '' }) {
  const [draft, setDraft] = useState({ ...initial, status: initialStatus });
  const [filters, setFilters] = useState({ ...initial, status: initialStatus });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    loadPaymentHistory({ ...filters, admin, page }).then(data => {
      if (active) { setResult(data); setLoading(false); }
    }).catch(() => { if (active) { setResult({ error: 'Unable to load payments.' }); setLoading(false); } });
    return () => { active = false; };
  }, [admin, filters, page, revision]);
  const field = (name, value) => setDraft(d => ({ ...d, [name]: value }));
  const pages = Math.max(1, Math.ceil((result.total || 0) / PAYMENT_PAGE_SIZE));
  return <section className="animate-page-fade space-y-5">
    <header><h1 className="text-2xl font-bold text-slate-900">{admin ? 'Admin payment history' : 'Payment history'}</h1>
      <p className="mt-1 text-sm text-slate-600">{admin ? 'Monitor gateway transactions and issued receipts.' : 'Review your payments and download digital receipts.'}</p></header>
    <form className="card-surface space-y-4 p-4 sm:p-5" onSubmit={e => { e.preventDefault(); setFilters({ ...draft }); setPage(1); }}>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3 [&>label]:min-w-0 [&_input]:min-w-0">
      <label><span className="field-label">Search</span><input className="field-input" value={draft.search} onChange={e => field('search', e.target.value)} placeholder="Reference or route" /></label>
      <label><span className="field-label">Status</span><select className="field-input" value={draft.status} onChange={e => field('status', e.target.value)}>{filtersList()}</select></label>
      <label><span className="field-label">Sort</span><select className="field-input" value={draft.sort} onChange={e => field('sort', e.target.value)}>
        {[['newest','Newest first'],['oldest','Oldest first'],['amount_high','Highest amount'],['amount_low','Lowest amount']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {['from','to'].map(n => <label key={n}><span className="field-label">{n === 'from' ? 'From date' : 'To date'}</span><input type="date" className="field-input" min={n === 'to' ? draft.from || undefined : undefined} max={n === 'from' ? draft.to || undefined : undefined} value={draft[n]} onChange={e => field(n, e.target.value)} /></label>)}
      </div>
      <div className="flex flex-wrap gap-2"><button className="btn-primary">Apply filters</button><button type="button" className="btn-secondary" onClick={() => { const cleared = { ...initial, status: initialStatus }; setDraft(cleared); setFilters(cleared); setPage(1); }}>Clear</button></div>
    </form>
    {loading ? <div role="status" className="skeleton h-24 rounded-lg" /> : result.error ?
      <p role="alert" className="text-red-800">{result.error} <button className="underline" onClick={() => setRevision(r => r + 1)}>Retry</button></p> :
      result.rows?.length ? admin ? <PaymentTable rows={result.rows} /> : <div className="grid gap-3">{result.rows.map(row => <PaymentRow key={row.gateway_payment_id} row={row} admin={admin} />)}</div> :
        <p className="card-surface p-5 text-sm text-slate-600">No payments match these filters.</p>}
    {!loading && !result.error && <nav aria-label="Payment pages" className="flex flex-wrap items-center justify-between gap-2">
      <button className="btn-secondary" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-4 w-4" /> Previous</button>
      <span className="text-sm">Page {page} of {pages}</span>
      <button className="btn-secondary" disabled={page >= pages || loading} onClick={() => setPage(p => p + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
    </nav>}
  </section>;
}
function filtersList() { return filters.map(([v,l]) => <option key={v} value={v}>{l}</option>); }
