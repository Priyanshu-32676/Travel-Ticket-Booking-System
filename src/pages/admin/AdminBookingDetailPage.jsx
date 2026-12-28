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
  const [conflictNotice, setConflictNotice] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);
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
    setConflictNotice('');
    const { error: actionError } = await fn();
    setBusy(false);
    if (actionError) {
      if (actionError.toLowerCase().includes('not allowed')) {
        setConflictNotice(
          'This booking was updated by another admin. The latest details have been loaded.'
        );
        loadDetail();
      } else {
        toast.error(actionError);
      }
      return;
    }
    toast.success(successMessage);
    loadDetail();
  }

  async function handleConfirmCancel() {
    setBusy(true);
    setConflictNotice('');
    const { error: cancelError } = await cancelAdminBooking(id, cancelRemarks);
    setBusy(false);
    setCancelOpen(false);
    if (cancelError) {
      if (cancelError.toLowerCase().includes('not allowed')) {
        setConflictNotice(
          'This booking was updated by another admin. The latest details have been loaded.'
        );
        loadDetail();
      } else {
        toast.error(cancelError);
      }
      return;
    }
    toast.success('Booking cancelled.');
    setCancelRemarks('');
    loadDetail();
  }

  const statusMeta = getBookingStatusMeta(booking?.status);
  const canCancel = Boolean(
    booking?.status && CANCELLABLE_BOOKING_STATUSES.includes(booking.status)
  );

  function renderNextAction() {
    if (!booking) return null;

    switch (booking.status) {
      case 'request_submitted':
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(
                () => startBookingReview(booking.id),
                'Booking moved to under review.'
              )
            }
            className="btn-primary w-full"
          >
            Start review
          </button>
        );
      case 'under_review':
      case 'quotation_rejected':
        return (
          <Link
            to={`/admin/quotations?bookingId=${booking.id}&ref=${encodeURIComponent(
              booking.reference || ''
            )}`}
            className="btn-primary w-full"
          >
            Create quotation
          </Link>
        );
      case 'quotation_sent':
        return (
          <p className="text-sm text-slate-600">
            Waiting for customer response to the quotation.
          </p>
        );
      case 'payment_pending':
      case 'payment_rejected':
        return (
          <p className="text-sm text-slate-600">
            Waiting for customer payment submission.
          </p>
        );
      case 'receipt_submitted':
      case 'payment_verification':
        return (
          <Link
            to="/admin/payments?filter=needs_action"
            className="btn-primary w-full"
          >
            Verify payment
          </Link>
        );
      case 'payment_verified':
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(
                () => startBookingProcessing(booking.id),
                'Booking moved to booking in progress.'
              )
            }
            className="btn-primary w-full"
          >
            Start booking processing
          </button>
        );
      case 'booking_in_progress':
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmAction('confirm')}
            className="btn-primary w-full"
          >
            Confirm booking
          </button>
        );
      case 'confirmed':
        return (
          <p className="text-sm font-medium text-emerald-700">
            Booking is confirmed.
          </p>
        );
      case 'cancelled':
        return (
          <p className="text-sm text-slate-600">This booking is cancelled.</p>
        );
      default:
        return null;
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to All Bookings</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Manage booking</h1>
      </div>

      {conflictNotice ? (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {conflictNotice}
        </div>
      ) : null}

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadDetail} />
      ) : null}

      {!loading && !error && booking ? (
        <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
          {/* Left column: Journey & Passengers */}
          <div className="space-y-6 lg:col-span-2">
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Journey details
              </h2>
              <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Reference
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {booking.reference}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Customer
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {booking.customerName}
                    {booking.customerPhone ? ` (${booking.customerPhone})` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Travel type
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {booking.travelType}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Route</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {booking.source} to {booking.destination}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Journey date
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {formatDate(booking.journeyDate)}
                  </dd>
                </div>
                {booking.returnDate ? (
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Return date
                    </dt>
                    <dd className="mt-0.5 text-slate-900">
                      {formatDate(booking.returnDate)}
                    </dd>
                  </div>
                ) : null}
                {booking.specialRequirements ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500">
                      Special requirements
                    </dt>
                    <dd className="mt-0.5 text-slate-800">
                      {booking.specialRequirements}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {booking.travelType === 'Train' ? (
                <div className="mt-5 border-t border-slate-200 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Train details
                  </h3>
                  <dl className="mt-3 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Booking type
                      </dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {booking.bookingType
                          ? booking.bookingType === 'tatkal'
                            ? 'Tatkal'
                            : 'Normal'
                          : 'Not provided'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Train number or name
                      </dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {booking.trainNumberOrName || 'Not provided'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Class
                      </dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {booking.trainClass || 'Not provided'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Boarding station
                      </dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {booking.boardingStation || 'Not provided'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}
            </section>

            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Passengers ({booking.passengers?.length || 0})
              </h2>
              {booking.passengers?.length ? (
                <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
                  {booking.passengers.map((p, idx) => (
                    <li
                      key={p.id || idx}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                    >
                      <span className="font-medium text-slate-900">
                        {p.fullName}
                      </span>
                      <span className="capitalize text-slate-600">
                        {p.age} yrs · {p.gender} · {p.passengerType}
                        {booking.travelType === 'Train'
                          ? ` · Berth: ${p.berthPreference || 'Not provided'}`
                          : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-600">
                  No passengers listed.
                </p>
              )}
            </section>

            {booking.quotations?.length ? (
              <section className="card-surface p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Quotations
                </h2>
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
          </div>

          {/* Right column: Status, Next Action, Timeline */}
          <div className="space-y-6">
            <section className="card-surface space-y-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Next action
                </h2>
                <StatusBadge
                  label={statusMeta.label}
                  variant={statusMeta.variant}
                />
              </div>

              {renderNextAction()}

              {canCancel ? (
                <div className="border-t border-slate-200 pt-4">
                  <label htmlFor="admin-cancel-remarks" className="field-label">
                    Cancellation reason (optional)
                  </label>
                  <input
                    id="admin-cancel-remarks"
                    type="text"
                    value={cancelRemarks}
                    onChange={(e) => setCancelRemarks(e.target.value)}
                    className="field-input mb-3"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setCancelOpen(true)}
                    className="btn-secondary w-full border-red-300 text-red-700 hover:bg-red-50"
                  >
                    Cancel booking
                  </button>
                </div>
              ) : null}
            </section>

            {booking.history?.length ? (
              <section className="card-surface p-6">
                <h2 className="text-base font-semibold text-slate-900">
                  Timeline
                </h2>
                <ol className="mt-4 space-y-3 text-sm">
                  {booking.history.map((entry) => (
                    <li
                      key={entry.id}
                      className="border-l-2 border-slate-200 pl-3"
                    >
                      <p className="font-medium text-slate-900">
                        {getBookingStatusMeta(entry.newStatus).label}
                      </p>
                      {entry.remarks ? (
                        <p className="text-xs text-slate-600">
                          {entry.remarks}
                        </p>
                      ) : null}
                      <p className="text-xs text-slate-400">
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmAction === 'confirm'}
        title="Confirm booking?"
        message={`Confirm finalizing booking ${booking?.reference}?`}
        confirmLabel="Confirm booking"
        onConfirm={() => {
          setConfirmAction(null);
          runAction(() => confirmBooking(booking.id), 'Booking confirmed.');
        }}
        onCancel={() => setConfirmAction(null)}
        busy={busy}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel booking?"
        message={`Confirm cancelling booking ${booking?.reference}. This action cannot be undone.`}
        confirmLabel="Cancel booking"
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelOpen(false)}
        busy={busy}
      />
    </div>
  );
}
