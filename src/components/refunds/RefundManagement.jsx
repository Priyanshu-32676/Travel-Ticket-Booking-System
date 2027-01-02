import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listMyBookings } from '../../services/bookingService';
import { refundCaseAction, uploadCaseProof } from '../../services/refundCaseService';
import SignedReceiptActions from '../history/SignedReceiptActions';
import { formatCurrency, formatIndiaDateTime } from '../../utils/formatters';

const states = ['REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','APPROVED','REJECTED','PROCESSING','REFUNDED','REFUND_FAILED'];
export const reasons = [['booking_failed','Ticket could not be issued'],['cancellation','Cancellation request'],['debit_reported','Payment failed but debit reported'],['other','Other']];
export const label = value => String(value || '').toLowerCase().replace(/_/g, ' ').replace(/^./, x => x.toUpperCase());
export const money = (paise, currency) => formatCurrency(Number(paise || 0) / 100, currency || 'INR');
function parsePaise(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function CaseActions({ row, admin, external, run, busy }) {
  const [amount, setAmount] = useState(String((row.requested_paise || 0) / 100));
  const [remarks, setRemarks] = useState('');
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState('original');
  const [confirmed, setConfirmed] = useState(false);
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [upi, setUpi] = useState('');
  const [revealed, setRevealed] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const actions = [];
  if (admin) {
    if (['REQUESTED','AWAITING_RECONCILIATION','REFUND_FAILED'].includes(row.status)) actions.push(['review','Begin review']);
    if (['REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','REFUND_FAILED'].includes(row.status)) {
      actions.push(['reconcile','Check payment status'],['approve','Approve amount'],['reject','Reject request']);
    }
    if (['REQUESTED','UNDER_REVIEW','APPROVED'].includes(row.status)) actions.push(['investigate','Await reconciliation']);
    if (row.status === 'APPROVED') actions.push(['process','Start manual processing']);
    if (row.status === 'PROCESSING' && row.method === 'original') actions.push(['record_gateway','Verify Razorpay refund ID']);
    if (row.status === 'PROCESSING' && row.method === 'external') actions.push(['proof','Upload proof'],['external_complete','Record external transfer']);
    if (external && ['UNDER_REVIEW','APPROVED'].includes(row.status)) {
      if (!row.external_allowed) actions.push(['authorize_external','Authorize alternative destination']);
      else if (row.destination_mask) actions.push(['reveal_destination','View restricted destination'],['verify_destination','Confirm destination verification']);
    }
  } else if (external && row.external_allowed && ['UNDER_REVIEW','APPROVED'].includes(row.status)) actions.push(['submit_destination','Provide refund UPI ID']);
  async function submit(event) {
    event.preventDefault(); setError('');
    const data = { id: row.id };
    if (action === 'approve') {
      data.amount_paise = parsePaise(amount); data.policy_confirmed = confirmed; data.remarks = remarks; data.cancellation_confirmed = cancelConfirmed;
      if (!data.amount_paise || !confirmed || !remarks.trim()) { setError('Enter an amount, review remarks and confirm eligibility.'); return; }
    }
    if (['reject','authorize_external'].includes(action)) data.remarks = remarks;
    if (action === 'authorize_external' && !confirmed) { setError('Confirm the alternative method is permitted.'); return; }
    if (action === 'verify_destination') { if (!confirmed) { setError('Confirm destination verification.'); return; } data.verified = true; }
    if (action === 'process') { data.method = method; if (!confirmed) { setError('Confirm the manual processing checks.'); return; } }
    if (action === 'record_gateway') data.refund_id = reference;
    if (action === 'external_complete') { data.utr = reference; data.bank_confirmed = confirmed; }
    if (action === 'submit_destination') data.upi = upi;
    if (action === 'proof') {
      if (!file) { setError('Choose a proof image.'); return; }
      const ok = await run(() => uploadCaseProof(row.id, file)); if (ok) setAction(''); return;
    }
    if (action === 'reveal_destination') {
      try { const result = await refundCaseAction(action, data); setRevealed(result.upi); setAction(''); }
      catch (e) { setError(e.message); } return;
    }
    const ok = await run(() => refundCaseAction(action, data));
    if (ok) { setAction(''); setUpi(''); setConfirmed(false); setRemarks(''); setReference(''); setRevealed(''); }
  }
  return <div className="space-y-3">
    {revealed && <p className="rounded bg-amber-50 p-2 text-sm">Restricted UPI ID: {revealed} <button className="underline" onClick={() => setRevealed('')}>Hide</button></p>}
    {row.status === 'REFUNDED' && <div><h3 className="text-sm font-semibold">Refund acknowledgement</h3>
      <SignedReceiptActions refundId={row.id} admin={admin} /></div>}
    {admin && row.has_proof && <button className="btn-secondary" onClick={() => run(async () => {
      const { url } = await refundCaseAction('proof_url', { id: row.id }); window.open(url, '_blank', 'noopener,noreferrer');
    })}>View proof</button>}
    {actions.length > 0 && <label className="block"><span className="field-label">{admin ? 'Review action' : 'Refund destination'}</span>
      <select className="field-input" value={action} onChange={e => { setAction(e.target.value); setConfirmed(false); setError(''); setRemarks(''); setReference(''); }}>
        <option value="">Choose an action</option>{actions.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
      </select></label>}
    {action && <form onSubmit={submit} className="space-y-3 rounded-lg bg-slate-50 p-4">
      {action === 'process' && <><p className="text-sm">Initiate the refund manually in the Razorpay dashboard after this step. External transfers require separate authorization.</p>
        <label className="field-label">Method<select className="field-input" value={method} onChange={e => setMethod(e.target.value)}>
          <option value="original">Original payment method</option>{external && row.destination_verified && <option value="external">External manual transfer</option>}</select></label></>}
      {action === 'record_gateway' && <><a className="underline text-brand-800" href="https://dashboard.razorpay.com/" target="_blank" rel="noreferrer">Open Razorpay Dashboard</a>
        <label className="field-label">Razorpay refund ID<input className="field-input" value={reference} onChange={e => setReference(e.target.value)} placeholder={row.gateway_refund_id || 'rfnd_…'} required={!row.gateway_refund_id} /></label></>}
      {action === 'external_complete' && <label className="field-label">Bank transaction reference / UTR<input className="field-input" value={reference} onChange={e => setReference(e.target.value)} required /></label>}
      {['approve','reject','authorize_external'].includes(action) && <label className="field-label">Review remarks<textarea className="field-input" maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} required /></label>}
      {action === 'approve' && <label className="field-label">Approved amount (INR)<input className="field-input" value={amount} onChange={e => setAmount(e.target.value)} required /></label>}
      {action === 'approve' && <p className="text-sm"><a className="underline" href="/refund-policy" target="_blank" rel="noreferrer">Review published refund policy</a></p>}
      {action === 'approve' && row.reason === 'cancellation' && <label className="flex gap-2 text-sm"><input type="checkbox" checked={cancelConfirmed} onChange={e => setCancelConfirmed(e.target.checked)} required /> Travel cancellation has been confirmed and may be recorded.</label>}
      {action === 'submit_destination' && <label className="field-label">Refund UPI ID<input className="field-input" value={upi} onChange={e => setUpi(e.target.value)} required autoComplete="off" /><span className="text-xs text-slate-600">Only provide this for the authorized alternative refund.</span></label>}
      {action === 'proof' && <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setFile(e.target.files?.[0])} required />}
      {['approve','process','authorize_external','verify_destination','external_complete'].includes(action) && <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} required />
        {action === 'approve' ? 'I checked the cancellation policy, eligibility and amount.' : action === 'process' ? 'I checked for pending refunds or reversals and the approved amount.' : action === 'authorize_external' ? 'Original refund is unsuitable and external processing is permitted.' : action === 'verify_destination' ? 'I independently verified this destination.' : 'I checked the bank transfer and proof. This is a manual record.'}</label>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="btn-primary" disabled={busy}>Confirm action</button>
    </form>}
  </div>;
}

export default function RefundManagement({ admin = false }) {
  const [params] = useSearchParams();
  const [rows, setRows] = useState([]), [external, setExternal] = useState(false);
  const [bookings, setBookings] = useState([]), [bookingId, setBookingId] = useState(params.get('booking') || '');
  const [reason, setReason] = useState('booking_failed'), [detail, setDetail] = useState('');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [selected, setSelected] = useState('');
  async function load() {
    try { const data = await refundCaseAction('list'); setRows(data.rows || []); setExternal(data.external_enabled === true); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); if (!admin) listMyBookings({ page: 1, pageSize: 100 }).then(r => setBookings(r.data || [])); }, [admin]);
  async function run(fn) {
    setBusy(true); setError('');
    try { await fn(); await load(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
  }
  async function request(e) {
    e.preventDefault();
    if (await run(() => refundCaseAction('request', { booking_id: bookingId, reason, detail }))) { setDetail(''); setBookingId(''); }
  }
  const filtered = rows.filter(r => (!status || r.status === status) && [r.id,r.booking_reference,r.customer_name,r.payment_reference].some(v => String(v || '').toLowerCase().includes(search.toLowerCase())));
  const pending = rows.filter(r => !['REJECTED','REFUNDED','REFUND_FAILED'].includes(r.status));
  return <section className="space-y-5 animate-page-fade">
    <header><h1 className="text-2xl font-bold text-slate-900">{admin ? 'Refund Management' : 'Refund History'}</h1>
      <p className="mt-1 text-sm text-slate-600">{admin ? 'Review requests and record manually processed refunds.' : 'Request a review and follow your refund progress.'}</p></header>
    {admin && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
      ['Pending requests',pending.length],['Under review',rows.filter(r => r.status === 'UNDER_REVIEW').length],
      ['Approved',rows.filter(r => r.status === 'APPROVED').length],['Processing',rows.filter(r => r.status === 'PROCESSING').length],
      ['Completed',rows.filter(r => r.status === 'REFUNDED').length],['Rejected',rows.filter(r => r.status === 'REJECTED').length],
      ['Outstanding approved',money(pending.reduce((n,r) => n + Number(r.approved_paise || 0),0),'INR')],
      ['Total refunded',money(rows.filter(r => r.status === 'REFUNDED').reduce((n,r) => n + Number(r.approved_paise || 0),0),'INR')]
    ].map(([title,value]) => <div className="a-stat card-surface" key={title}><p className="text-sm text-slate-600">{title}</p><p className="a-n">{value}</p></div>)}</div>}
    {!admin && <form className="card-surface space-y-3 p-5" onSubmit={request}><h2 className="font-semibold">Request a refund or payment investigation</h2>
      <label className="field-label">Booking<select className="field-input" value={bookingId} onChange={e => setBookingId(e.target.value)} required><option value="">Select booking</option>
        {bookingId && !bookings.some(b => b.id === bookingId) && <option value={bookingId}>Selected booking</option>}
        {bookings.map(b => <option key={b.id} value={b.id}>{b.reference} · {b.source} to {b.destination}</option>)}</select></label>
      <label className="field-label">Reason<select className="field-input" value={reason} onChange={e => setReason(e.target.value)}>{reasons.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="field-label">Details<textarea className="field-input" maxLength={500} value={detail} onChange={e => setDetail(e.target.value)} required /></label>
      <button className="btn-primary" disabled={busy}>Submit request</button></form>}
    <div className="flex flex-wrap gap-3"><input aria-label="Search reference or customer" className="field-input flex-1" placeholder="Search reference or customer" value={search} onChange={e => setSearch(e.target.value)} />
      <select aria-label="Status" className="field-input sm:w-56" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{states.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>
      <button className="btn-secondary" onClick={() => { setLoading(true); setError(''); load(); }}>Refresh</button></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {admin && !loading && filtered.length > 0 && <div className="card-surface overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-slate-100 text-slate-700"><tr>{['Booking / case','Customer','Payment','Refund','Reason','Status','Requested',''].map((h,i) => <th className="p-3" key={i}>{h}</th>)}</tr></thead>
      <tbody>{filtered.map(row => <tr className="border-t border-slate-200" key={row.id}>
        <td className="p-3"><p className="font-semibold">{row.booking_reference}</p><p className="text-xs text-slate-500">{row.id}</p></td>
        <td className="p-3">{row.customer_name}</td><td className="p-3">{row.payment_reference || 'Unverified'}<p>{row.payment_method || 'Unavailable'}</p></td>
        <td className="p-3">{row.approved_paise ? money(row.approved_paise,row.currency) : money(row.requested_paise,row.currency)}</td>
        <td className="p-3">{label(row.reason)}{row.destination_mask && <p>{row.destination_mask}</p>}</td>
        <td className="p-3">{label(row.status)}</td><td className="p-3">{formatIndiaDateTime(row.created_at)}</td>
        <td className="p-3"><button className="btn-secondary" onClick={() => setSelected(row.id)}>Review</button></td>
      </tr>)}</tbody></table></div>}
    {loading ? <p role="status">Loading refund cases…</p> : !filtered.length ? <p className="card-surface p-5 text-sm">No refund cases match.</p> : filtered.filter(row => !admin || selected === row.id).map(row => <article className="card-surface space-y-3 p-5" key={row.id}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">{row.booking_reference} · {label(row.reason)}</h2><p className="break-all text-xs text-slate-500">Case {row.id}</p></div>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-900">{label(row.status)}</span></div>
      <dl className="grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-slate-500">Requested</dt><dd>{money(row.requested_paise,row.currency)}</dd></div>
        <div><dt className="text-slate-500">Approved</dt><dd>{row.approved_paise ? money(row.approved_paise,row.currency) : 'Awaiting review'}</dd></div>
        <div><dt className="text-slate-500">Date</dt><dd>{formatIndiaDateTime(row.created_at)} IST</dd></div>
        <div><dt className="text-slate-500">Eligibility</dt><dd>{label(row.eligibility)}</dd></div>
        {admin && <><div><dt>Customer</dt><dd>{row.customer_name}</dd></div><div><dt>Payment</dt><dd className="break-all">{row.payment_reference || 'Unverified'}</dd></div><div><dt>Method</dt><dd>{row.payment_method || 'Unavailable'}</dd></div></>}
        {row.destination_mask && <div><dt>Destination</dt><dd>{row.destination_mask} · {row.destination_verified ? 'Verified' : 'Unverified'}</dd></div>}
      </dl>
      <p className="text-sm text-slate-700">{row.detail}</p>{row.remarks && <p className="text-sm text-slate-600">Review: {row.remarks}</p>}
      {(row.gateway_refund_id || row.external_utr) && <p className="text-sm">Refund reference · {row.gateway_refund_id || row.external_utr}</p>}
      {row.method === 'external' && <p className="text-xs text-slate-600">External transfer · manually recorded, bank credit unverified</p>}
      <div className="flex flex-wrap gap-2"><button className="btn-secondary" onClick={() => setSelected(selected === row.id ? '' : row.id)}>{selected === row.id ? 'Close details' : 'Open details'}</button>
        <Link className="btn-secondary" to={`${admin ? '/admin' : '/customer'}/bookings/${row.booking_id}`}>View booking</Link></div>
      {selected === row.id && <><div className="text-sm text-slate-600">{row.history?.map((h,i) => <p key={i}>{label(h.status)} · {formatIndiaDateTime(h.created_at)}</p>)}</div>
        <CaseActions key={row.id + row.status + row.destination_verified + row.has_proof} row={row} admin={admin} external={external} run={run} busy={busy} /></>}
    </article>)}
  </section>;
}
