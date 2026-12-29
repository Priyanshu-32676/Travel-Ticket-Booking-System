import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CreditCard, ExternalLink } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getReceiptSignedUrl,
  listAdminPayments,
  rejectPayment,
  startPaymentVerification,
  verifyPayment,
} from '../../services/adminService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

export default function AdminPaymentsPage() {
  useDocumentTitle('Payments');
  const [searchParams] = useSearchParams();
  const needsActionOnly = searchParams.get('filter') === 'needs_action';

  const [payments, setPayments] = useState([]);
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [error, setError] = useState('');

  async function loadPayments() {
    setLoading(true);
    setError('');
    const result = await listAdminPayments();
    if (result.error) {
      setError(result.error);
      setPayments([]);
    } else {
      const all = result.data || [];
      setPayments(
        needsActionOnly
          ? all.filter(
              (p) =>
                p.status === 'submitted' || p.status === 'under_verification'
            )
          : all
      );
    }
    setLoading(false);
  }

  useEffect(() => {
    loadPayments();
  }, [needsActionOnly]);

  async function handleViewReceipt(receiptId) {
    const { url, error: urlError } = await getReceiptSignedUrl(receiptId);
    if (urlError || !url) {
      toast.error(urlError || 'Unable to open receipt.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleStartVerification(paymentId) {
    setBusyId(paymentId);
    const { error: err } = await startPaymentVerification(paymentId);
    setBusyId(null);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success('Payment verification started.');
    loadPayments();
  }

  async function executeConfirmAction() {
    if (!confirmState) return;
    const { paymentId, action } = confirmState;
    setBusyId(paymentId);

    if (action === 'verify') {
      const { error: err } = await verifyPayment(paymentId);
      setBusyId(null);
      setConfirmState(null);
      if (err) {
        toast.error(err);
        return;
      }
      toast.success('Payment verified.');
      loadPayments();
    } else if (action === 'reject') {
      const reason = (rejectionReasons[paymentId] || '').trim();
      const { error: err } = await rejectPayment(paymentId, reason);
      setBusyId(null);
      setConfirmState(null);
      if (err) {
        toast.error(err);
        return;
      }
      toast.success('Payment rejected.');
      loadPayments();
    }
  }

  function requestReject(paymentId) {
    const reason = (rejectionReasons[paymentId] || '').trim();
    if (!reason) {
      toast.error('Enter a rejection reason before rejecting.');
      return;
    }
    setConfirmState({ paymentId, action: 'reject' });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {needsActionOnly ? 'Payments to verify' : 'Payments'}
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
                    {item.bookingReference} · {item.gatewayProvider === 'razorpay' ? 'Razorpay payment ID' : 'UTR'}: {item.utrNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatCurrency(item.amount, item.currency)} ·{' '}
                    {formatDateTime(item.submittedAt)}
                  </p>
                  {!item.gatewayProvider && (item.collectorName || item.collectorUpiId) ? (
                    <p className="mt-1 text-xs text-slate-700">
                      Expected account:{' '}
                      <span className="font-medium text-slate-900">
                        {item.collectorName || 'Admin'}
                      </span>
                      {item.collectorUpiId ? ` (${item.collectorUpiId})` : ''}
                    </p>
                  ) : null}
                </div>
                <StatusBadge label={item.status} />
              </div>

              {item.receipt?.id ? (
                <div>
                  <button
                    type="button"
                    onClick={() => handleViewReceipt(item.receipt.id)}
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
                  disabled={busyId === item.id}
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
                      Rejection reason (required to reject)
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
                    disabled={busyId === item.id}
                    onClick={() =>
                      setConfirmState({ paymentId: item.id, action: 'verify' })
                    }
                    className="btn-primary"
                  >
                    Verify payment
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => requestReject(item.id)}
                    className="btn-secondary border-red-300 text-red-700 hover:bg-red-50"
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

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.action === 'verify'
            ? 'Verify payment?'
            : 'Reject payment?'
        }
        message={
          confirmState?.action === 'verify'
            ? 'Confirm that the payment matches agency bank/UPI records.'
            : 'Confirm rejecting this payment with the entered reason.'
        }
        confirmLabel={
          confirmState?.action === 'verify' ? 'Verify payment' : 'Reject payment'
        }
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmState(null)}
        busy={Boolean(busyId)}
      />
    </div>
  );
}
