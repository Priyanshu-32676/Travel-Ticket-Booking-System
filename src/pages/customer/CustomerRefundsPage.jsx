import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import PageTop from '../../components/look/PageTop';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { Facts, FoldRow } from '../../components/common/ListTools';
import StatusBadge from '../../components/common/StatusBadge';
import { Sheet } from '../../components/ridemate/ui';
import { CaseActions, label, money, reasons } from '../../components/refunds/RefundManagement';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listMyBookings } from '../../services/bookingService';
import { refundCaseAction } from '../../services/refundCaseService';
import { formatDate, formatIndiaDateTime } from '../../utils/formatters';

const TONE = { REFUNDED: 'success', REJECTED: 'danger', REFUND_FAILED: 'danger' };

// The customer's refunds: what was asked, where it stands, and a new request in a sheet.
export default function CustomerRefundsPage() {
  useDocumentTitle('Refund history');
  const [params, setParams] = useSearchParams();
  const wanted = params.get('booking') || '';
  const [rows, setRows] = useState(null);
  const [external, setExternal] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [form, setForm] = useState({ booking: wanted, reason: 'booking_failed', detail: '' });
  const [open, setOpen] = useState(Boolean(wanted));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try { const data = await refundCaseAction('list'); setRows(data.rows || []); setExternal(data.external_enabled === true); setError(''); }
    catch (e) { setError(e.message); setRows((r) => r ?? []); }
  }, []);
  useEffect(() => { load(); listMyBookings({ page: 1, pageSize: 100 }).then((r) => setBookings(r.data || [])); }, [load]);

  async function run(action) {
    setBusy(true); setError('');
    try { await action(); await load(); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
  }
  const close = () => { setOpen(false); setError(''); if (wanted) setParams({}, { replace: true }); };
  async function request(e) {
    e.preventDefault();
    if (await run(() => refundCaseAction('request', { booking_id: form.booking, reason: form.reason, detail: form.detail }))) { setForm({ booking: '', reason: 'booking_failed', detail: '' }); setSent(true); close(); }
  }
  const put = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const known = bookings.some((b) => b.id === form.booking);
  const askButton = <button type="button" className="btn-primary min-h-[48px]" onClick={() => { setSent(false); setOpen(true); }}><Plus className="h-5 w-5" aria-hidden="true" />Ask for a refund</button>;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageTop title="Refund history" photo="train" />
      {sent ? <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3.5 text-sm font-semibold text-emerald-900 ring-1 ring-inset ring-emerald-200">Request sent. Our team reads it and answers here.</p> : null}
      {rows === null ? <div role="status" aria-label="Loading your refunds" className="skeleton h-48 rounded-2xl" />
        : error && !rows.length && !open ? <ErrorState message={error} onRetry={() => { setRows(null); load(); }} />
          : !rows.length ? <EmptyState art="train" title="No refunds" description="A ticket could not be issued, or money left your bank without a booking? Tell us here." action={askButton} />
            : (
              <>
                {error && !open ? <p role="alert" className="text-sm font-semibold text-red-700">{error}</p> : null}
                <ul className="list-card">{rows.map((r) => (
                  <li key={r.id}>
                    <FoldRow icon={RefreshCw} title={label(r.reason)} text={`${formatDate(r.created_at)}, ${r.booking_reference}`} side={money(r.approved_paise || r.requested_paise, r.currency)} badge={<StatusBadge label={label(r.status)} variant={TONE[r.status] ?? 'warning'} />}>
                      <Facts rows={[['Requested', money(r.requested_paise, r.currency)], ['Approved', r.approved_paise ? money(r.approved_paise, r.currency) : 'Awaiting review'], ['Eligibility', label(r.eligibility)],
                        r.destination_mask ? ['Destination', `${r.destination_mask}, ${r.destination_verified ? 'verified' : 'not verified yet'}`] : null, r.gateway_refund_id || r.external_utr ? ['Refund reference', r.gateway_refund_id || r.external_utr] : null]} />
                      {r.detail ? <p className="mt-4 text-sm text-slate-700">{r.detail}</p> : null}
                      {r.remarks ? <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><span className="font-bold text-ink">Our answer: </span>{r.remarks}</p> : null}
                      {r.method === 'external' ? <p className="mt-2 text-xs text-slate-600">Sent by bank transfer and written down by hand. Please check your bank for the credit.</p> : null}
                      {r.history?.length ? <ol className="mt-4 space-y-1.5 border-l-2 border-slate-200 pl-4 text-sm">{r.history.map((h, i) => <li key={i}><span className="font-semibold text-ink">{label(h.status)}</span> <span className="text-slate-600">{formatIndiaDateTime(h.created_at)}</span></li>)}</ol> : null}
                      <div className="mt-4 space-y-3"><CaseActions key={r.id + r.status + r.destination_verified} row={r} admin={false} external={external} run={run} busy={busy} />
                        <Link className="trip-tool" to={`/customer/bookings/${r.booking_id}`}>View booking<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link></div>
                    </FoldRow>
                  </li>
                ))}</ul>
                {askButton}
              </>
            )}
      <p className="text-sm text-slate-600">What comes back, and when, follows the rules of the railway or airline and our <Link to="/refund-and-cancellation" className="font-semibold text-action-700 underline underline-offset-4">refund policy</Link>.</p>

      <Sheet open={open} title="Ask for a refund" onClose={close}>
        <form onSubmit={request} className="space-y-4">
          <label className="block"><span className="field-label">Booking</span><select className="field-input" value={form.booking} onChange={put('booking')} required><option value="">Choose a booking</option>
            {form.booking && !known ? <option value={form.booking}>Selected booking</option> : null}{bookings.map((b) => <option key={b.id} value={b.id}>{b.source} to {b.destination}, {b.reference}</option>)}</select></label>
          <fieldset><legend className="field-label">What happened?</legend><div className="mt-2 flex flex-wrap gap-2">{reasons.map(([v, t]) => <label key={v} className="pick-chip"><input type="radio" name="reason" value={v} checked={form.reason === v} onChange={put('reason')} className="sr-only" />{t}</label>)}</div></fieldset>
          <label className="block"><span className="field-label">Details</span><textarea rows={3} className="field-input" maxLength={500} value={form.detail} onChange={put('detail')} placeholder="Date, amount and what you saw" required /></label>
          {error ? <p role="alert" className="text-sm font-semibold text-red-700">{error}</p> : null}
          <button className="btn-primary min-h-[50px] w-full" disabled={busy}>{busy ? 'Sending...' : 'Send request'}</button>
        </form>
      </Sheet>
    </div>
  );
}
