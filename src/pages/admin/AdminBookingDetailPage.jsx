import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  cancelAdminBooking,
  confirmBooking,
  getAdminBookingDetail,
  startBookingProcessing,
  startBookingReview,
} from '../../services/adminService';
import { CANCELLABLE_BOOKING_STATUSES } from '../../services/bookingService';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  getBookingStatusMeta,
} from '../../utils/formatters';

export default function AdminBookingDetailPage() {
  const { id } = useParams();
  useDocumentTitle('Manage booking');

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelRemarks, setCancelRemarks] = useState('');

  async function loadDetail() {
    setLoading(true);
    setError('');
    const result = await getAdminBookingDetail(id);
    if (result.error) {
      setError(result.error);
      setBooking(null);
    } else {
      setBooking(result.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDetail();
  }, [id]);

  async function runAction(fn, successMessage) {
    setBusy(true);
    const { error: actionError } = await fn();
    setBusy(false);
    if (actionError) {
      toast.error(actionError);
      return;
    }
    toast.success(successMessage);
    loadDetail();
  }

  async function handleCancel() {
    setBusy(true);
    const { error: cancelError } = await cancelAdminBooking(id, cancelRemarks);
    setBusy(false);
    if (cancelError) {
      toast.error(cancelError);
      return;
    }
    toast.success('Booking cancelled.');
    setCancelOpen(false);
    setCancelRemarks('');
    loadDetail();
  }

  const statusMeta = getBookingStatusMeta(booking?.status);
  const canCancel = Boolean(
    booking?.status && CANCELLABLE_BOOKING_STATUSES.includes(booking.status)
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Bookings</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Manage booking</h1>
      </div>

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadDetail} />
      ) : null}

      {!loading && !error && booking ? (
        <div className="space-y-6">
          <section className="card-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-bold text-slate-900">
                {booking.reference}
              </p>
              <StatusBadge label={statusMeta.label} variant={statusMeta.variant} />
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">Customer</dt>
                <dd className="mt-0.5 text-slate-900">
                  {booking.customerName}
                  {booking.customerPhone ? ` (${booking.customerPhone})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Travel type</dt>
                <dd className="mt-0.5 text-slate-900">{booking.travelType}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Route</dt>
                <dd className="mt-0.5 text-slate-900">
                  {booking.source} to {booking.destination}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Journey date</dt>
                <dd className="mt-0.5 text-slate-900">
                  {formatDate(booking.journeyDate)}
                </dd>
              </div>
              {booking.returnDate ? (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Return date</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {formatDate(booking.returnDate)}
                  </dd>
                </div>
              ) : null}
              {booking.specialRequirements ? (
                <div className="sm:col-span-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Special requirements
                  </dt>
                  <dd className="mt-0.5 text-slate-800">
                    {booking.specialRequirements}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-5 flex flex-wrap gap-3">
              {booking.status === 'request_submitted' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => startBookingReview(booking.id),
                      'Booking moved to under review.'
                    )
                  }
                  className="btn-primary"
                >
                  Start review
                </button>
              ) : null}

              {booking.status === 'under_review' ||
              booking.status === 'quotation_rejected' ? (
                <Link to="/admin/quotations" className="btn-primary">
                  Create or send quotation
                </Link>
              ) : null}

              {booking.status === 'payment_verified' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => startBookingProcessing(booking.id),
                      'Booking moved to booking in progress.'
                    )
                  }
                  className="btn-primary"
                >
                  Start booking processing
                </button>
              ) : null}

              {booking.status === 'booking_in_progress' &&
              booking.tickets?.length > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => confirmBooking(booking.id),
                      'Booking confirmed.'
                    )
                  }
                  className="btn-primary"
                >
                  Confirm booking
                </button>
              ) : null}
            </div>
          </section>

          {booking.passengers?.length ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Passengers</h2>
              <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
                {booking.passengers.map((p, idx) => (
                  <li
                    key={p.id || idx}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span className="font-medium text-slate-900">{p.fullName}</span>
                    <span className="capitalize text-slate-600">
                      {p.age} yrs · {p.gender} · {p.passengerType}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {booking.quotations?.length ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Quotations</h2>
              <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 text-sm">
                {booking.quotations.map((q) => (
                  <li
                    key={q.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <span>
                      {formatCurrency(q.totalAmount, q.currency)} · Valid until{' '}
                      {formatDateTime(q.validUntil)}
                    </span>
                    <StatusBadge label={q.status} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {booking.history?.length ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Status history
              </h2>
              <ol className="mt-3 space-y-2 text-sm">
                {booking.history.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-2 last:border-b-0"
                  >
                    <div>
                      <span className="font-medium text-slate-900">
                        {getBookingStatusMeta(entry.newStatus).label}
                      </span>
                      {entry.remarks ? (
                        <span className="ml-2 text-slate-600">
                          — {entry.remarks}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {canCancel ? (
            <section className="card-surface space-y-3 p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Cancel booking
              </h2>
              <div className="max-w-md">
                <label htmlFor="admin-cancel-remarks" className="field-label">
                  Remarks (optional)
                </label>
                <input
                  id="admin-cancel-remarks"
                  type="text"
                  value={cancelRemarks}
                  onChange={(e) => setCancelRemarks(e.target.value)}
                  className="field-input"
                />
              </div>
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="btn-secondary border-red-300 text-red-700 hover:bg-red-50"
              >
                Cancel booking
              </button>
              <ConfirmDialog
                open={cancelOpen}
                title="Cancel booking?"
                message={`Confirm cancelling booking ${booking.reference}.`}
                confirmLabel="Cancel booking"
                onConfirm={handleCancel}
                onCancel={() => setCancelOpen(false)}
                busy={busy}
              />
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
