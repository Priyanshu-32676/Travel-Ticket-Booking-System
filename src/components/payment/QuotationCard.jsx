import { useState } from 'react';
import { Clock } from 'lucide-react';
import StatusBadge from '../common/StatusBadge';
import { Sheet } from '../ridemate/ui';
import FlightDetails from '../booking/FlightDetails';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { offerRows } from '../../utils/flight';
import { timeLeft } from '../../utils/support';

export default function QuotationCard({ quotation, onAccept, onReject, hideAccept = false, children }) {
  const [confirmAction, setConfirmAction] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!quotation || quotation.status === 'draft') return null;

  const isExpired = Boolean(
    quotation.status === 'expired' ||
      (quotation.validUntil && new Date(quotation.validUntil) <= new Date())
  );
  const isSent = quotation.status === 'sent';
  const canRespond = isSent && !isExpired;

  const currency = quotation.currency || 'INR';

  async function handleConfirm() {
    if (!confirmAction) return;
    setSubmitting(true);
    if (confirmAction === 'accept' && onAccept) {
      await onAccept(quotation.id);
    } else if (confirmAction === 'reject' && onReject) {
      await onReject(quotation.id, remarks);
    }
    setSubmitting(false);
    setConfirmAction(null);
    setRemarks('');
  }

  return (
    <section className="card-surface overflow-hidden" aria-labelledby="quotation-heading">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-6">
        <h2 id="quotation-heading" className="text-lg font-bold text-ink">Your price</h2>
        <StatusBadge
          label={isExpired && isSent ? 'Expired' : { sent: 'Waiting for your answer', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' }[quotation.status] ?? quotation.status}
          variant={isExpired && isSent ? 'danger' : quotation.status === 'accepted' ? 'success' : quotation.status === 'rejected' ? 'danger' : 'info'}
        />
      </div>

      <div className="px-4 pb-4 sm:px-6 sm:pb-6">
        <dl className="mt-4 space-y-2.5 text-[15px] [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&_dd]:tabular-nums">
          <div><dt className="text-slate-600">Ticket fare</dt><dd className="font-semibold text-ink">{formatCurrency(quotation.amount, currency)}</dd></div>
          <div><dt className="text-slate-600">Service charge</dt><dd className="font-semibold text-ink">{formatCurrency(quotation.serviceCharge, currency)}</dd></div>
          {Number(quotation.discount) > 0 ? <div className="text-emerald-800"><dt>Coupon discount</dt><dd className="font-bold">-{formatCurrency(quotation.discount, currency)}</dd></div> : null}
          <div className="border-t border-dashed border-slate-300 pt-3"><dt className="font-bold text-ink">Total amount</dt><dd className="text-[26px] font-extrabold leading-none text-ink">{formatCurrency(quotation.totalAmount, currency)}</dd></div>
        </dl>
        {quotation.validUntil && !isExpired && ['sent', 'accepted'].includes(quotation.status) ? <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Clock className="h-4 w-4 shrink-0" aria-hidden="true" />Valid for {timeLeft(quotation.validUntil).replace(/ left$/, '')}, until {formatDateTime(quotation.validUntil)}</p>
          : quotation.validUntil ? <p className="mt-3 text-sm text-slate-600">Valid until: {formatDateTime(quotation.validUntil)}</p> : null}

        {children ? <div className="mt-5">{children}</div> : null}
        <FlightDetails title="Your flight" rows={offerRows(quotation.offer)} note={quotation.offer?.cancellation} className="mt-5 border-t border-slate-200 pt-4" />
        {quotation.notes ? <p className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700"><span className="font-bold text-ink">From our team: </span>{quotation.notes}</p> : null}
        {isExpired && isSent ? <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800" role="alert">This quotation has expired and can no longer be accepted.</p> : null}

        {isSent ? (
          <div className="mt-5 grid gap-2 sm:flex sm:flex-row-reverse sm:justify-end sm:gap-3">
            {!hideAccept ? <button type="button" disabled={!canRespond || !onAccept} onClick={() => setConfirmAction('accept')} className="btn-primary min-h-[50px] sm:px-8">Accept quotation</button> : null}
            <button type="button" disabled={!canRespond || !onReject} onClick={() => setConfirmAction('reject')} className="btn-secondary min-h-[48px]">Reject quotation</button>
          </div>
        ) : null}
      </div>

      <Sheet open={Boolean(confirmAction)} title={confirmAction === 'accept' ? 'Accept quotation?' : 'Reject quotation?'} onClose={() => { if (!submitting) setConfirmAction(null); }}
        footer={<><button type="button" disabled={submitting} onClick={() => setConfirmAction(null)} className="btn-secondary min-h-[48px] flex-1">Back</button><button type="button" disabled={submitting} onClick={handleConfirm} className="btn-primary min-h-[48px] flex-1">{submitting ? 'Please wait...' : confirmAction === 'accept' ? 'Accept quotation' : 'Reject quotation'}</button></>}>
        {confirmAction === 'accept' ? <p className="text-slate-700">You accept <strong className="text-ink">{formatCurrency(quotation.totalAmount, currency)}</strong>. Nothing is charged yet: you pay in the next step.</p> : (
          <>
            <p className="text-slate-700">This cannot be undone. We may send you another price.</p>
            <label className="mt-4 block"><span className="field-label">Why? (optional)</span><input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="field-input" placeholder="Too expensive, other timing" /></label>
          </>
        )}
      </Sheet>
    </section>
  );
}
