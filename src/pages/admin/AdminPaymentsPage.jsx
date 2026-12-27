import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CreditCard, ExternalLink } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminSignedUrl,
  listAdminPayments,
  rejectPayment,
  startPaymentVerification,
  verifyPayment,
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

  async function handleViewReceipt(filePath) {
    const { url, error: urlError } = await getAdminSignedUrl(
      'payment-receipts',
      filePath
    );
    if (urlError || !url) {
      toast.error(urlError || 'Unable to open receipt.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleStartVerification(paymentId) {
    const { error: err } = await startPaymentVerification(paymentId);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success('Payment verification started.');
    loadPayments();
  }

  async function handleVerify(paymentId) {
    const { error: err } = await verifyPayment(paymentId);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success('Payment verified.');
    loadPayments();
  }

  async function handleReject(paymentId) {
    const reason = (rejectionReasons[paymentId] || '').trim();
    if (!reason) {
      toast.error('Enter a rejection reason before rejecting.');
      return;
    }
    const { error: err } = await rejectPayment(paymentId, reason);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success('Payment rejected.');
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
                <StatusBadge label={item.status} />
              </div>

              {item.receipt?.file_path ? (
                <div>
                  <button
                    type="button"
                    onClick={() => handleViewReceipt(item.receipt.file_path)}
                    className="btn-secondary"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    <span>View receipt ({item.receipt.file_name})</span>
                  </button>
                </div>
              ) : null}

              {item.status === 'submitted' ? (
                <button
                  type="button"
                  onClick={() => handleStartVerification(item.id)}
                  className="btn-primary"
                >
                  Start verification
                </button>
              ) : null}

              {item.status === 'under_verification' ? (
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
                    onClick={() => handleVerify(item.id)}
                    className="btn-primary"
                  >
                    Verify payment
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(item.id)}
                    className="btn-secondary"
                  >
                    Reject
                  </button>
                </div>
              ) : null}

              {item.rejectionReason ? (
                <p className="text-xs text-red-700">
                  Rejection reason: {item.rejectionReason}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
