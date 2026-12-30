import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Check, Download, Mail, Phone } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import BookingFeedbackCard from '../../components/booking/BookingFeedbackCard';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import PaymentSuccess from '../../components/payment/PaymentSuccess';
import RazorpayCheckout from '../../components/payment/RazorpayCheckout';
import QuotationCard from '../../components/payment/QuotationCard';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  CANCELLABLE_BOOKING_STATUSES,
  cancelBooking,
  getMyBookingDetails,
} from '../../services/bookingService';
import { acceptQuotation, rejectQuotation } from '../../services/paymentService';
import {
  getRefundProofSignedUrl,
  submitRefundUpi,
} from '../../services/refundService';
import { getConfirmedTicketSignedUrl } from '../../services/ticketService';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatIndiaDateTime,
  getBookingStatusMeta,
} from '../../utils/formatters';

const PROGRESS_STEPS = [
  { id: 'request', label: 'Request submitted' },
  { id: 'review', label: 'Under review' },
  { id: 'quotation', label: 'Quotation' },
  { id: 'payment', label: 'Payment' },
  { id: 'processing', label: 'Processing' },
  { id: 'confirmed', label: 'Confirmed' },
];

const REFUND_PROGRESS_STEPS = [
  { id: 'payment_verified', label: 'Payment verified' },
  { id: 'refund_processing', label: 'Refund processing' },
  { id: 'refunded', label: 'Refunded' },
];

function getProgressIndex(status) {
  switch (status) {
    case 'request_submitted':
      return 0;
    case 'under_review':
      return 1;
    case 'quotation_sent':
    case 'quotation_rejected':
      return 2;
    case 'payment_pending':
    case 'receipt_submitted':
    case 'payment_verification':
    case 'payment_rejected':
    case 'payment_verified':
      return 3;
    case 'booking_in_progress':
      return 4;
    case 'confirmed':
      return 5;
    default:
      return -1;
  }
}

function getWhatToDoNow(booking) {
  if (!booking) return null;
  switch (booking.status) {
    case 'request_submitted':
      return 'Your request has been submitted. The agency will review it and send a quotation.';
    case 'under_review':
      return 'The agency is reviewing your request and preparing a quotation.';
    case 'quotation_sent':
      return 'Review the quotation below and accept or reject it before it expires.';
    case 'quotation_rejected':
      return 'You rejected the quotation. The agency may send a revised quotation or you can cancel.';
    case 'payment_pending':
      return 'Pay the accepted quotation securely with Razorpay below.';
    case 'receipt_submitted':
    case 'payment_verification':
      return 'Your payment proof has been submitted and is awaiting verification.';
    case 'payment_rejected':
      return 'Your previous payment was unsuccessful. You can retry securely with Razorpay.';
    case 'payment_verified':
    case 'booking_in_progress':
      return 'Your payment is verified. The agency is processing your ticket.';
    case 'confirmed':
      return booking.ticket
        ? 'Your booking is confirmed. Download your ticket below.'
        : 'Booking confirmed. Your ticket will appear here soon.';
    case 'refund_processing':
      return booking.refund?.lockedAt
        ? 'Ticket not available. Refund is processing to your locked destination.'
        : 'Ticket not available. Refund is processing. Confirm or update your refund UPI ID below.';
    case 'refunded':
      return 'Your full refund has been completed.';
    case 'cancelled':
      return 'This booking has been cancelled.';
    default:
      return null;
  }
}

export default function BookingDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings } = useAgencySettings();
  useDocumentTitle('Booking details');

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelRemarks, setCancelRemarks] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [refundUpiInput, setRefundUpiInput] = useState('');
  const [savingRefundUpi, setSavingRefundUpi] = useState(false);

  async function fetchDetails() {
    setLoading(true);
    setError('');
    const result = await getMyBookingDetails(id);
    if (result.error) {
      setError(result.error);
      setBooking(null);
    } else {
      setBooking(result.data);
      setRefundUpiInput(result.data?.refund?.refundUpiId || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchDetails();
  }, [id]);

  const [nowMs] = useState(() => Date.now());

  async function handleAcceptQuotation(quotationId) {
    const { error: acceptError } = await acceptQuotation(quotationId);
    if (acceptError) { toast.error(acceptError); return; }
    toast.success('Quotation accepted.');
    await fetchDetails();
  }

  async function handleRejectQuotation(quotationId, remarks) {
    const { error: rejectError } = await rejectQuotation(quotationId, remarks);
    if (rejectError) {
      toast.error(rejectError);
      return;
    }
    toast.success('Quotation rejected.');
    fetchDetails();
  }

  async function handleDownloadTicket(ticketId) {
    const { url, error: urlError } = await getConfirmedTicketSignedUrl(ticketId);
    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket right now.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleSaveRefundUpi(useOriginalMethod = false) {
    setSavingRefundUpi(true);
    const { error: upiError } = await submitRefundUpi(
      id,
      useOriginalMethod ? null : refundUpiInput
    );
    setSavingRefundUpi(false);
    if (upiError) {
      toast.error(upiError);
      return;
    }
    toast.success(
      useOriginalMethod
        ? 'Refund set to original payment method.'
        : 'Refund UPI ID saved.'
    );
    fetchDetails();
  }

  async function handleDownloadRefundProof(refundId) {
    const { url, error: urlError } = await getRefundProofSignedUrl(refundId);
    if (urlError || !url) {
      toast.error(urlError || 'Unable to download refund proof.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleConfirmCancel() {
    setCancelling(true);
    const { error: cancelError } = await cancelBooking(id, cancelRemarks);
    setCancelling(false);

    if (cancelError) {
      toast.error(cancelError);
      return;
    }

    toast.success('Booking cancelled.');
    setCancelOpen(false);
    setCancelRemarks('');
    fetchDetails();
  }

  const isQuotationExpired = Boolean(
    booking?.quotation?.validUntil &&
      new Date(booking.quotation.validUntil).getTime() < nowMs
  );

  const showPaymentSection = ['payment_pending', 'payment_rejected'].includes(booking?.status) &&
    booking?.quotation?.status === 'accepted' && !isQuotationExpired;

  const canCancel = Boolean(
    booking?.status && !booking.gatewayOrderState && CANCELLABLE_BOOKING_STATUSES.includes(booking.status)
  );

  const statusMeta = getBookingStatusMeta(booking?.status);
  const progressIdx = getProgressIndex(booking?.status);
  const whatToDoNow = getWhatToDoNow(booking);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/customer/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My bookings</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Booking details</h1>
      </div>

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={fetchDetails} />
      ) : null}

      {!loading && !error && booking ? (
        <div className="space-y-6">
          {/* Progress Bar & What to do now */}
          <section id="booking-summary" className="card-surface space-y-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-600">{booking.travelType} journey</p>
                <h2 className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{booking.source} → {booking.destination}</h2>
                <p className="mt-1 text-sm text-slate-600">{formatDate(booking.journeyDate)} · {booking.passengerCount ?? booking.passengers?.length ?? '—'} passenger(s)</p>
              </div>
              {booking.quotation?.totalAmount != null && <div><p className="text-xs font-medium text-slate-500">Quoted total</p>
                <p className="text-lg font-bold text-slate-900">{formatCurrency(booking.quotation.totalAmount, booking.quotation.currency)}</p></div>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Reference
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {booking.reference}
                </p>
              </div>
              <StatusBadge label={statusMeta.label} variant={statusMeta.variant} />
            </div>

            {booking.status === 'refund_processing' ||
            booking.status === 'refunded' ? (
              <nav aria-label="Refund progress">
                <ol className="grid gap-2 sm:grid-cols-3">
                  {REFUND_PROGRESS_STEPS.map((stepItem, idx) => {
                    const currentRefundIdx =
                      booking.status === 'refunded' ? 2 : 1;
                    const done = idx < currentRefundIdx;
                    const current = idx === currentRefundIdx;
                    return (
                      <li
                        key={stepItem.id}
                        aria-current={current ? 'step' : undefined}
                        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                          current
                            ? 'border-action-500 bg-action-50 text-action-700'
                            : done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {done ? (
                          <Check
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-current" />
                        )}
                        <span>{stepItem.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            ) : !['cancelled', 'quotation_rejected', 'payment_rejected'].includes(booking.status) ? (
              <nav aria-label="Booking progress">
                <ol className="grid gap-2 sm:grid-cols-6">
                  {PROGRESS_STEPS.map((stepItem, idx) => {
                    const done = idx < progressIdx;
                    const current = idx === progressIdx;
                    return (
                      <li
                        key={stepItem.id}
                        aria-current={current ? 'step' : undefined}
                        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
                          current
                            ? 'border-action-500 bg-action-50 text-action-700'
                            : done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {done ? (
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-current" />
                        )}
                        <span>{stepItem.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            ) : null}

            {whatToDoNow ? (
              <div className="rounded-md border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
                  What to do now
                </p>
                <p className="mt-1">{whatToDoNow}</p>
              </div>
            ) : null}

            <details className="border-t border-slate-200 pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-brand-800">Journey details</summary>
            <dl className="mt-3 grid gap-x-6 gap-y-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-medium text-slate-500">Travel type</dt>
                <dd className="mt-1 font-medium text-slate-900">{booking.travelType}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Route</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {booking.source} to {booking.destination}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Journey date</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatDate(booking.journeyDate)}
                </dd>
              </div>
              {booking.returnDate ? (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Return date</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {formatDate(booking.returnDate)}
                  </dd>
                </div>
              ) : null}
              {booking.specialRequirements ? (
                <div className="sm:col-span-2 lg:col-span-4">
                  <dt className="text-xs font-medium text-slate-500">
                    Special requirements
                  </dt>
                  <dd className="mt-1 text-slate-800">
                    {booking.specialRequirements}
                  </dd>
                </div>
              ) : null}
            </dl>
            {booking.travelType === 'Train' ? (
              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Train details
                </h3>
                <dl className="mt-3 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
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
                    <dt className="text-xs font-medium text-slate-500">Class</dt>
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
            </details>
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
                      {booking.travelType === 'Train'
                        ? ` · Berth: ${p.berthPreference || 'Not provided'}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {booking.quotation && booking.quotation.status !== 'draft' ? (
            <QuotationCard
              quotation={booking.quotation}
              onAccept={handleAcceptQuotation}
              onReject={handleRejectQuotation}
            />
          ) : null}

          {booking.status === 'quotation_sent' && isQuotationExpired ? (
            <section className="card-surface p-6">
              <div
                role="alert"
                className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                This quotation has expired. Please contact our support team to request an updated quotation before making a payment.
              </div>
            </section>
          ) : null}

          {showPaymentSection ? (
            <section className="card-surface space-y-5 p-6">
              <h2 className="text-lg font-semibold text-slate-900">Payment</h2>
              <RazorpayCheckout bookingId={booking.id} quotationId={booking.quotation.id} gatewayOrderState={booking.gatewayOrderState} onUpdate={fetchDetails} onVerified={() => navigate('/customer/bookings/' + booking.id + '/payment-success')} />
            </section>
          ) : null}

          {booking.payment?.gatewayProvider === 'razorpay' && booking.payment.status === 'verified' ? (
            <PaymentSuccess booking={booking} />
          ) : null}
          {booking.payment && booking.payment.gatewayProvider !== 'razorpay' && !showPaymentSection ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Payment</h2>
              {booking.payment.status === 'verified' && <div role="status" className="motion-enter mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-semibold">Payment verified</p>
                <p>Your payment for {booking.reference} has been verified.</p>
                <p className="mt-1">{formatCurrency(booking.payment.amount, booking.payment.currency)} · {formatIndiaDateTime(booking.payment.verifiedAt || booking.payment.createdAt)} IST</p>
              </div>}
              <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
                <p className="font-medium text-slate-900">
                  {booking.payment.gatewayProvider === 'razorpay' ? 'Razorpay payment ID' : 'UTR'}: {booking.payment.utrNumber}
                </p>
                {booking.payment.status === 'submitted' ? (
                  <p className="mt-1 text-sky-800">
                    Payment submitted. Awaiting verification.
                  </p>
                ) : booking.payment.status ? (
                  <p className="mt-1 capitalize text-slate-700">
                    Status: {booking.payment.status.replace(/_/g, ' ')}
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

          {booking.ticket ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Ticket</h2>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    Ticket number: {booking.ticket.ticketNumber || 'Issued'}
                  </p>
                  {booking.ticket.uploadedAt ? (
                    <p className="text-xs text-slate-500">
                      Uploaded: {formatDateTime(booking.ticket.uploadedAt)}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTicket(booking.ticket.id)}
                  className="btn-primary"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download ticket</span>
                </button>
              </div>
            </section>
          ) : booking.status === 'confirmed' ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Ticket</h2>
              <p className="mt-2 text-sm text-slate-600">
                Booking confirmed. Your ticket will appear here soon.
              </p>
            </section>
          ) : null}

          {booking.refund &&
          (booking.status === 'refund_processing' ||
            booking.status === 'refunded') ? (
            <section className="card-surface space-y-4 p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                {booking.status === 'refunded'
                  ? 'Refund completed'
                  : 'Ticket not available. Refund is processing'}
              </h2>
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Full refundable amount
                  </dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {formatCurrency(
                      booking.refund.amountDue,
                      booking.refund.currency
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Reason</dt>
                  <dd className="mt-1 text-slate-900">
                    {booking.refund.reason}
                  </dd>
                </div>
                {booking.refund.targetAt &&
                booking.status === 'refund_processing' ? (
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Expected by
                    </dt>
                    <dd className="mt-1 text-slate-900">
                      {formatDateTime(booking.refund.targetAt)}
                    </dd>
                  </div>
                ) : null}
                {booking.status === 'refunded' ? (
                  <>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Refunded amount
                      </dt>
                      <dd className="mt-1 font-semibold text-emerald-700">
                        {formatCurrency(
                          booking.refund.refundAmount,
                          booking.refund.currency
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Refund UTR
                      </dt>
                      <dd className="mt-1 font-mono text-slate-900">
                        {booking.refund.refundUtr}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Refund date
                      </dt>
                      <dd className="mt-1 text-slate-900">
                        {formatDate(booking.refund.refundDate)}
                      </dd>
                    </div>
                  </>
                ) : null}
              </dl>

              {booking.status === 'refund_processing' ? (
                booking.refund.lockedAt ? (
                  <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    Refund destination locked:{' '}
                    <span className="font-semibold text-slate-900">
                      {booking.refund.refundUpiId || 'Original payment method'}
                    </span>
                  </p>
                ) : booking.payment?.gatewayProvider === 'razorpay' ? (
                  <p className="text-sm text-slate-700">Your refund will be sent to the original Razorpay payment method.</p>
                ) : (
                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <div className="max-w-md">
                      <label htmlFor="refund-upi" className="field-label">
                        Your UPI ID for refund
                      </label>
                      <input
                        id="refund-upi"
                        type="text"
                        value={refundUpiInput}
                        disabled={savingRefundUpi}
                        onChange={(e) => setRefundUpiInput(e.target.value)}
                        placeholder="yourname@bank"
                        className="field-input"
                      />
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={savingRefundUpi || !refundUpiInput.trim()}
                        onClick={() => handleSaveRefundUpi(false)}
                        className="btn-primary"
                      >
                        {savingRefundUpi ? 'Saving...' : 'Save refund UPI'}
                      </button>
                      <button
                        type="button"
                        disabled={savingRefundUpi}
                        onClick={() => handleSaveRefundUpi(true)}
                        className="btn-secondary"
                      >
                        Use original payment method
                      </button>
                    </div>
                  </div>
                )
              ) : null}

              {booking.status === 'refunded' && booking.refund.proofPath ? (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadRefundProof(booking.refund.id)
                    }
                    className="btn-secondary"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download refund proof</span>
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          <BookingFeedbackCard
            bookingId={booking.id}
            isEligible={booking.status === 'confirmed' && Boolean(booking.ticket)}
          />

          {settings?.phone || settings?.email ? (
            <section className="card-surface space-y-3 p-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Need help?
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Contact us if you have questions about this booking.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                {settings?.phone ? (
                  <a
                    href={`tel:${settings.phone}`}
                    className="btn-secondary"
                  >
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    <span>Call</span>
                  </a>
                ) : null}
                {settings?.email ? (
                  <a
                    href={`mailto:${settings.email}?subject=${encodeURIComponent(
                      `Booking Help: ${booking.reference}`
                    )}`}
                    className="btn-secondary"
                  >
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    <span>Email</span>
                  </a>
                ) : null}
              </div>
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
                <label htmlFor="cancel-remarks" className="field-label">
                  Reason for cancellation (optional)
                </label>
                <input
                  id="cancel-remarks"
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
                message={`Confirm cancelling booking ${booking.reference}. This action cannot be undone.`}
                confirmLabel="Cancel booking"
                onConfirm={handleConfirmCancel}
                onCancel={() => setCancelOpen(false)}
                busy={cancelling}
              />
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
