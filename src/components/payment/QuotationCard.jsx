import { useState } from 'react';
import ConfirmDialog from '../common/ConfirmDialog';
import StatusBadge from '../common/StatusBadge';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function QuotationCard({ quotation, onRespond }) {
  const [confirmAction, setConfirmAction] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!quotation) return null;

  const isExpired = Boolean(
    quotation.validUntil && new Date(quotation.validUntil) < new Date()
  );
  const isPending = quotation.status === 'pending' || quotation.status === 'sent';
  const canRespond = isPending && !isExpired && typeof onRespond === 'function';

  const currency = quotation.currency || 'INR';

  async function handleConfirm() {
    if (!confirmAction || !onRespond) return;
    setSubmitting(true);
    await onRespond(quotation.id, confirmAction);
    setSubmitting(false);
    setConfirmAction(null);
  }

  return (
    <section className="card-surface p-6" aria-labelledby="quotation-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="quotation-heading" className="text-lg font-semibold text-slate-900">
          Quotation
        </h2>
        <StatusBadge
          label={isExpired && isPending ? 'Expired' : quotation.status}
          variant={
            isExpired && isPending
              ? 'danger'
              : quotation.status === 'accepted'
                ? 'success'
                : quotation.status === 'rejected'
                  ? 'danger'
                  : 'info'
          }
        />
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-medium text-slate-500">Base price</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {formatCurrency(quotation.basePrice, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Service charge</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {formatCurrency(quotation.serviceCharge, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Total payable</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {formatCurrency(quotation.totalAmount, currency)}
          </dd>
        </div>
      </dl>

      {quotation.validUntil ? (
        <p className="mt-3 text-xs text-slate-600">
          Valid until: {formatDateTime(quotation.validUntil)}
        </p>
      ) : null}

      {quotation.notes ? (
        <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {quotation.notes}
        </p>
      ) : null}

      {isExpired && isPending ? (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
          This quotation has expired and can no longer be accepted.
        </p>
      ) : null}

      {canRespond ? (
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setConfirmAction('accept')}
            className="btn-primary"
          >
            Accept quotation
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('reject')}
            className="btn-secondary"
          >
            Reject quotation
          </button>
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
