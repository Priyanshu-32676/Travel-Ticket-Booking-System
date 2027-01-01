import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Download } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Photo from '../../components/look/Photo';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import FlightDetails from '../../components/booking/FlightDetails';
import QuotationActions from '../../components/admin/QuotationActions';
import { offerRows, wishRows } from '../../utils/flight';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  cancelAdminBooking,
  confirmBooking,
  getAdminBookingDetail,
  startBookingProcessing,
  startBookingReview,
} from '../../services/adminService';
import {
  completeRefund,
  getRefundProofSignedUrl,
  lockRefundDestination,
  uploadRefundProof,
} from '../../services/refundService';
import { CANCELLABLE_BOOKING_STATUSES } from '../../services/bookingService';
import { refundCaseAction } from '../../services/refundCaseService';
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
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [refundUtr, setRefundUtr] = useState('');
  const [refundDate, setRefundDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date()
    )
  );
  const [proofFile, setProofFile] = useState(null);
  const [legacyDestination, setLegacyDestination] = useState('');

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
    setLegacyDestination('');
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

  async function handleInitiateRefund() {
    if (!unavailableReason.trim()) {
      toast.error('Please enter a reason.');
      return;
    }
    setConfirmAction(null);
    await runAction(async () => {
      try {
        await refundCaseAction('admin_request', { booking_id: booking.id, reason: 'booking_failed', detail: unavailableReason.trim() });
        return { error: null };
      } catch (error) { return { error: error.message }; }
    }, 'Refund review requested. Open Refund Management to continue.');
    setUnavailableOpen(false);
    setUnavailableReason('');
  }

  async function handleUploadRefundProof() {
    if (!booking?.refund?.id || !proofFile) return;
    setBusy(true);
    const { error: uploadErr } = await uploadRefundProof(
      booking.refund.id,
      proofFile
    );
    setBusy(false);
    if (uploadErr) {
      toast.error(uploadErr);
      return;
    }
    toast.success('Refund proof uploaded.');
    setProofFile(null);
    loadDetail();
  }

  async function handleDownloadRefundProof() {
    if (!booking?.refund?.id) return;
    const { url, error: urlErr } = await getRefundProofSignedUrl(
      booking.refund.id
    );
    if (urlErr || !url) {
      toast.error(urlErr || 'Unable to download refund proof.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleCompleteRefund() {
    if (!booking?.refund) return;
    setConfirmAction(null);
    await runAction(
      () =>
        completeRefund({
          bookingId: booking.id,
          amount: booking.refund.amountDue,
          utr: refundUtr,
          refundDate,
          attachProof: Boolean(booking.refund.proofPath),
        }),
      'Booking marked as refunded.'
    );
    setRefundUtr('');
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
            Waiting for the customer to complete Razorpay Checkout.
          </p>
        );
      case 'receipt_submitted':
      case 'payment_verification':
        return <p className="text-sm text-slate-600">This is a historical payment awaiting verification. Manual payment approval is disabled.</p>;
      case 'payment_verified':
        return (
          <div className="space-y-3">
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
            {!booking.tickets?.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setUnavailableOpen((prev) => !prev)}
                className="btn-secondary w-full border-amber-300 text-amber-800 hover:bg-amber-50"
              >
                Ticket not available
              </button>
            ) : null}
          </div>
        );
      case 'booking_in_progress':
        return (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAction('confirm')}
              className="btn-primary w-full"
            >
              Confirm booking
            </button>
            {!booking.tickets?.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setUnavailableOpen((prev) => !prev)}
                className="btn-secondary w-full border-amber-300 text-amber-800 hover:bg-amber-50"
              >
                Ticket not available
              </button>
            ) : null}
          </div>
        );
      case 'refund_processing': {
        const rf = booking.refund;
        if (!rf) {
          return (
            <p className="text-sm text-slate-600">
              Refund record is being processed.
            </p>
          );
        }
        if (booking.payments?.[0]?.gatewayProvider === 'razorpay') {
          return <p className="text-sm text-slate-600">Refund status is synchronized from Razorpay. Manage any authorized refund in your Razorpay dashboard.</p>;
        }
        return (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="font-semibold text-slate-900">
                Full refund due: {formatCurrency(rf.amountDue, rf.currency)}
              </p>
              <p className="text-xs text-slate-600">Reason: {rf.reason}</p>
              <p className="text-xs text-slate-600">
                Destination:{' '}
                <span className="font-medium text-slate-900">
                  {rf.refundUpiId || 'Original payment method'}
                </span>
              </p>
              {rf.refundUpiId && <button type="button" className="underline text-brand-800" onClick={async () => {
                if (legacyDestination) { setLegacyDestination(''); return; }
                try { const result = await refundCaseAction('legacy_destination', { booking_id: booking.id }); setLegacyDestination(result.upi); }
                catch { toast.error('Restricted destination access is unavailable.'); }
              }}>{legacyDestination ? 'Hide restricted destination' : 'View restricted destination'}</button>}
              {legacyDestination && <p className="text-xs">{legacyDestination}</p>}
            </div>

            {!rf.lockedAt ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmAction('lock_refund')}
                className="btn-primary w-full"
              >
                Lock refund destination
              </button>
            ) : (
              <div className="space-y-4">
                <p className="text-xs font-medium text-emerald-700">
                  Destination locked on {formatDateTime(rf.lockedAt)}
                </p>
                {booking.payments?.[0]?.gatewayProvider === 'razorpay' ? (
                  <p className="text-sm text-slate-700">Issue the refund in Razorpay and confirm it has processed before recording the refund here.</p>
                ) : null}

                {!rf.proofPath ? (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <label htmlFor="refund-proof-file" className="field-label">
                      Refund proof (optional, JPG/PNG/WEBP, max 5 MB)
                    </label>
                    <input
                      id="refund-proof-file"
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      disabled={busy}
                      onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                      className="file-field"
                    />
                    {proofFile ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleUploadRefundProof}
                        className="btn-secondary w-full"
                      >
                        Upload refund proof
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleDownloadRefundProof}
                    className="btn-secondary w-full"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download refund proof</span>
                  </button>
                )}

                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label htmlFor="refund-amount" className="field-label">
                      Refund amount ({rf.currency})
                    </label>
                    <input
                      id="refund-amount"
                      type="number"
                      readOnly
                      disabled
                      value={rf.amountDue}
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="refund-utr" className="field-label">
                      Refund UTR <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="refund-utr"
                      type="text"
                      required
                      disabled={busy}
                      value={refundUtr}
                      onChange={(e) => setRefundUtr(e.target.value)}
                      placeholder="6-64 character UTR"
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="refund-date" className="field-label">
                      Refund date <span aria-hidden="true">*</span>
                    </label>
                    <input
                      id="refund-date"
                      type="date"
                      required
                      disabled={busy}
                      value={refundDate}
                      onChange={(e) => setRefundDate(e.target.value)}
                      className="field-input"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy || !refundUtr.trim() || !refundDate}
                    onClick={() => setConfirmAction('complete_refund')}
                    className="btn-primary w-full"
                  >
                    Mark as refunded
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      }
      case 'refunded': {
        const rf = booking.refund;
        return (
          <div className="space-y-2 text-sm">
            <p className="font-medium text-slate-900">
              Full refund completed.
            </p>
            {rf ? (
              <div className="space-y-1 text-xs text-slate-600">
                <p>
                  Amount: {formatCurrency(rf.refundAmount, rf.currency)}
                </p>
                <p>UTR: {rf.refundUtr}</p>
                <p>Date: {formatDate(rf.refundDate)}</p>
                {rf.proofPath ? (
                  <button
                    type="button"
                    onClick={handleDownloadRefundProof}
                    className="btn-secondary mt-2 w-full"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download refund proof</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      }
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
        <h1 className="mt-2 text-3xl font-bold text-ink">Manage booking</h1>
      </div>

      {conflictNotice ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {conflictNotice}
        </div>
      ) : null}

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadDetail} />
      ) : null}

      {!loading && !error && booking ? (
        <>
        <div className="a-trip on-dark" aria-hidden="true">
          <div className="v-legs"><span>{booking.source}</span><span>{booking.destination}</span></div>
          <Photo type={(booking.travelType || 'train').toLowerCase()} />
        </div>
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
              <FlightDetails title="Flight the customer wants" rows={wishRows(booking.flight)} className="mt-5 border-t border-slate-200 pt-4" />
            </section>

            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Passengers ({booking.passengers?.length || 0})
              </h2>
              {booking.passengers?.length ? (
                <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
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
                <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm">
                  {booking.quotations.map((q) => (
                    <li
                      key={q.id}
                      className="space-y-3 px-4 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {formatCurrency(q.totalAmount, q.currency)} · Valid until{' '}
                          {formatDateTime(q.validUntil)}
                        </span>
                        <StatusBadge label={q.status} />
                      </div>
                      <FlightDetails title="Offered flight" rows={offerRows(q.offer)} note={q.offer?.cancellation} className="" />
                      <QuotationActions quotation={q} bookingStatus={booking.status} onDone={loadDetail} />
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

              {unavailableOpen &&
              (booking.status === 'payment_verified' ||
                booking.status === 'booking_in_progress') ? (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <label htmlFor="unavailable-reason" className="field-label">
                    Reason ticket is not available{' '}
                    <span aria-hidden="true">*</span>
                  </label>
                  <textarea
                    id="unavailable-reason"
                    rows={2}
                    maxLength={500}
                    value={unavailableReason}
                    onChange={(e) => setUnavailableReason(e.target.value)}
                    placeholder="Explain why the ticket cannot be issued"
                    className="field-input"
                  />
                  <button
                    type="button"
                    disabled={busy || !unavailableReason.trim()}
                    onClick={() => setConfirmAction('initiate_refund')}
                    className="btn-primary w-full"
                  >
                    Request refund review
                  </button>
                </div>
              ) : null}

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
                <ol className="v-log mt-4">
                  {booking.history.map((entry) => (
                    <li
                      key={entry.id}
                      className=""
                    >
                      <p className="font-medium text-slate-900">
                        {getBookingStatusMeta(entry.newStatus).label}
                      </p>
                      {entry.remarks ? (
                        <p className="text-xs text-slate-600">
                          {entry.remarks}
                        </p>
                      ) : null}
                      <p className="text-xs text-slate-600">
                        {formatDateTime(entry.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
        </div>
        </>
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
        open={confirmAction === 'initiate_refund'}
        title="Request refund review?"
        message={`Submit booking ${booking?.reference} for manual refund review?`}
        confirmLabel="Request review"
        onConfirm={handleInitiateRefund}
        onCancel={() => setConfirmAction(null)}
        busy={busy}
      />

      <ConfirmDialog
        open={confirmAction === 'lock_refund'}
        title="Lock refund destination?"
        message={`Lock refund destination (${booking?.refund?.refundUpiId || 'Original payment method'}) before transferring funds?`}
        confirmLabel="Lock destination"
        onConfirm={() => {
          setConfirmAction(null);
          runAction(
            () =>
              lockRefundDestination(
                booking.id,
                booking?.refund?.refundUpiId || null
              ),
            'Refund destination locked.'
          );
        }}
        onCancel={() => setConfirmAction(null)}
        busy={busy}
      />

      <ConfirmDialog
        open={confirmAction === 'complete_refund'}
        title="Mark booking as refunded?"
        message={`Confirm full refund of ${formatCurrency(booking?.refund?.amountDue, booking?.refund?.currency)} with UTR ${refundUtr}?`}
        confirmLabel="Mark as refunded"
        onConfirm={handleCompleteRefund}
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
