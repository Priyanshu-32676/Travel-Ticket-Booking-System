import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CreditCard } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  listAdminPayments,
  reviewAdminPayment,
} from '../../services/adminService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function AdminPaymentsPage() {
  useDocumentTitle('Payment verification');

  const [payments, setPayments] = useState([]);
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadPayments() {
    setLoading(true);
    setError('');
    const result = await listAdminPayments();
    if (result.error) {
      setError(result.error);
      setPayments([]);
    } else {
      setPayments(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPayments();
  }, []);

  async function handleReview(paymentId, decision) {
    const reason = (rejectionReasons[paymentId] || '').trim();
    if (decision === 'reject' && !reason) {
      toast.error('Enter a rejection reason before rejecting.');
      return;
    }

    const { error: reviewError } = await reviewAdminPayment({
      paymentId,
      decision,
      reason,
    });
    if (reviewError) {
      toast.error(reviewError);
      return;
    }

    toast.success(
      decision === 'verify' ? 'Payment verified.' : 'Payment rejected.'
    );
    loadPayments();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Payment verification
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Check submitted UTR numbers and receipts against agency payment records.
        </p>
      </div>

      {loading ? <LoadingState label="Loading payments..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadPayments} />
      ) : null}
      {!loading && !error && payments.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No payments to verify"
          description="Submitted customer payment proofs and verification history will appear here."
        />
      ) : null}

      {!loading && !error && payments.length > 0 ? (
        <div className="space-y-4">
          {payments.map((item) => (
            <div key={item.id} className="card-surface space-y-3 p-5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {item.bookingReference} · UTR: {item.utrNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatCurrency(item.amount, item.currency)} ·{' '}
                    {formatDateTime(item.submittedAt)}
                  </p>
                </div>
                {item.status ? <StatusBadge label={item.status} /> : null}
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[220px] flex-1">
                  <label
                    htmlFor={`reject-reason-${item.id}`}
                    className="field-label"
                  >
                    Rejection reason (required if rejecting)
                  </label>
                  <input
                    id={`reject-reason-${item.id}`}
                    type="text"
                    value={rejectionReasons[item.id] || ''}
                    onChange={(e) =>
                      setRejectionReasons((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    className="field-input"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleReview(item.id, 'verify')}
                  className="btn-primary"
                >
                  Verify payment
                </button>
                <button
                  type="button"
                  onClick={() => handleReview(item.id, 'reject')}
                  className="btn-secondary"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
