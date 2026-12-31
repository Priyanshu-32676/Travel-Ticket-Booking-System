import { useState } from 'react';
import ConfirmDialog from '../common/ConfirmDialog';
import StatusBadge from '../common/StatusBadge';
import FlightDetails from '../booking/FlightDetails';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { offerRows } from '../../utils/flight';

export default function QuotationCard({ quotation, onAccept, onReject, hideAccept = false }) {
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
    <section className="card-surface p-6" aria-labelledby="quotation-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="quotation-heading" className="text-lg font-semibold text-slate-900">
          Quotation
        </h2>
        <StatusBadge
          label={isExpired && isSent ? 'expired' : quotation.status}
          variant={
            isExpired && isSent
              ? 'danger'
              : quotation.status === 'accepted'
                ? 'success'
                : quotation.status === 'rejected'
                  ? 'danger'
                  : 'info'
          }
        />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-medium text-slate-500">Base price</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {formatCurrency(quotation.amount, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Service charge</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {formatCurrency(quotation.serviceCharge, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Total amount</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {formatCurrency(quotation.totalAmount, currency)}
          </dd>
        </div>
      </dl>

      <FlightDetails title="Your flight" rows={offerRows(quotation.offer)} note={quotation.offer?.cancellation} className="mt-5 border-t border-slate-200 pt-4" />

      {quotation.validUntil ? (
        <p className="mt-3 text-xs text-slate-600">
          Valid until: {formatDateTime(quotation.validUntil)}
        </p>
      ) : null}

      {quotation.notes ? (
        <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {quotation.notes}
        </p>
      ) : null}

      {isExpired && isSent ? (
        <p
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          role="alert"
        >
          This quotation has expired and can no longer be accepted.
        </p>
      ) : null}

      {isSent ? (
        <div className="mt-5 space-y-3">
          {canRespond ? (
            <div>
              <label htmlFor="quotation-remarks" className="field-label">
                Remarks (optional if rejecting)
              </label>
              <input
                id="quotation-remarks"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Reason for rejecting, if applicable"
                className="field-input"
              />
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            {!hideAccept ? <button
              type="button"
              disabled={!canRespond || !onAccept}
              onClick={() => setConfirmAction('accept')}
              className="btn-primary"
            >
              Accept quotation
            </button> : null}
            <button
              type="button"
              disabled={!canRespond || !onReject}
              onClick={() => setConfirmAction('reject')}
              className="btn-secondary"
            >
              Reject quotation
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction === 'accept' ? 'Accept quotation?' : 'Reject quotation?'
        }
        message={
          confirmAction === 'accept'
            ? `Confirm accepting this quotation for ${formatCurrency(quotation.totalAmount, currency)}.`
            : 'Confirm rejecting this quotation. This action cannot be undone.'
        }
        confirmLabel={
          confirmAction === 'accept' ? 'Accept quotation' : 'Reject quotation'
        }
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
        busy={submitting}
      />
    </section>
  );
}
