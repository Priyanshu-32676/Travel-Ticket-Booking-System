import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Bus, ChevronDown, Clock, Download, Mail, MessageCircle, Phone, Plane, Ticket, TrainFront } from 'lucide-react';
import { Facts } from '../../components/common/ListTools';
import { Sheet } from '../../components/ridemate/ui';
import BookingSteps from '../../components/booking/BookingSteps';
import BookingFeedbackCard from '../../components/booking/BookingFeedbackCard';
import ErrorState from '../../components/common/ErrorState';
import StatusBadge from '../../components/common/StatusBadge';
import PaymentSuccess from '../../components/payment/PaymentSuccess';
import RazorpayCheckout from '../../components/payment/RazorpayCheckout';
import QuotationCard from '../../components/payment/QuotationCard';
import CouponBox from '../../components/offers/CouponBox';
import FlightDetails from '../../components/booking/FlightDetails';
import { wishRows } from '../../utils/flight';
import { supportLink, timeLeft } from '../../utils/support';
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

const FOLD = 'flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 font-bold text-ink sm:px-6 [&::-webkit-details-marker]:hidden';
const HELP = 'flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl bg-slate-50 text-[13px] font-bold text-ink ring-1 ring-inset ring-slate-200 hover:bg-slate-100';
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
      return booking.quotation?.status === 'expired'
        ? 'The last quotation is no longer valid. We are checking the fare again and will send you a new one. Nothing was charged.'
        : 'The agency is reviewing your request and preparing a quotation.';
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
  const [savingRefundUpi, setSavingRefundUpi] = useState(false);

  // quiet: the page stays as it is while the new price loads
  async function fetchDetails(quiet = false) {
    if (quiet !== true) setLoading(true);
    setError('');
    const result = await getMyBookingDetails(id);
    if (result.error) {
      setError(result.error);
      setBooking(null);
    } else {
      setBooking(result.data);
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
      null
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

  // One step for the bar at the bottom of a phone. It leads to the place on this page, where the full price stands.
  const left = ['quotation_sent', 'payment_pending', 'payment_rejected'].includes(booking?.status) ? timeLeft(booking?.quotation?.validUntil, nowMs) : '';
  const total = formatCurrency(booking?.quotation?.totalAmount, booking?.quotation?.currency);
  const step = showPaymentSection ? { label: 'Go to payment', target: 'pay', note: total }
    : booking?.status === 'quotation_sent' && !isQuotationExpired ? { label: 'See the price', target: 'quote', note: total }
      : booking?.ticket ? { label: 'Download ticket', note: booking.ticket.ticketNumber || booking.reference } : null;
  function takeStep() {
    if (!step.target) { handleDownloadTicket(booking.ticket.id); return; }
    document.getElementById(step.target)?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  const statusMeta = getBookingStatusMeta(booking?.status);
  const progressIdx = getProgressIndex(booking?.status);
  const whatToDoNow = getWhatToDoNow(booking);
  const Icon = { Train: TrainFront, Flight: Plane, Bus }[booking?.travelType] ?? TrainFront;
  const people = booking?.passengerCount ?? booking?.passengers?.length ?? 'Not given';

  return (
    <div className="space-y-4">
      <Link to="/customer/bookings" className="-ml-1 inline-flex min-h-[36px] items-center gap-1.5 px-1 text-sm font-semibold text-slate-600 hover:text-ink max-lg:hidden"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to My trips</Link>
      <h1 className="page-title">Booking details</h1>

      {loading ? <div role="status" aria-label="Loading booking details" className="space-y-4"><div className="skeleton h-64 rounded-2xl" /><div className="skeleton h-40 rounded-2xl" /></div> : null}
      {!loading && error ? <ErrorState message={error} onRetry={fetchDetails} /> : null}

      {!loading && !error && booking ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
          <div className="min-w-0 space-y-4">
          <section id="booking-summary" className="card-surface scroll-mt-20 overflow-hidden">
            <div className="on-dark bg-hero px-4 pb-5 pt-4 text-white sm:px-6 sm:pt-5">
              <div className="flex items-center justify-between gap-3"><p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-200"><Icon className="h-5 w-5 shrink-0 text-glow" aria-hidden="true" />{booking.travelType}, {formatDate(booking.journeyDate)}</p><StatusBadge label={statusMeta.label} variant={statusMeta.variant} /></div>
              <h2 className="journey-way mt-4 text-xl sm:text-2xl"><span className="block">{booking.source}</span><span className="sr-only"> to </span><span className="block">{booking.destination}</span></h2>
              <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-3 text-sm [&_dd]:mt-0.5 [&_dd]:font-bold [&_dt]:text-xs [&_dt]:text-slate-300">
                {booking.ticket?.ticketNumber ? <div><dt>{booking.travelType === 'Flight' ? 'PNR' : 'PNR / ticket'}</dt><dd className="tabular-nums">{booking.ticket.ticketNumber}</dd></div> : null}
                <div><dt>Passengers</dt><dd>{people}</dd></div>
                <div><dt>Reference</dt><dd className="tabular-nums">{booking.reference}</dd></div>
              </dl>
            </div>
            <div className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
              {['refund_processing', 'refunded'].includes(booking.status) ? <BookingSteps slim steps={REFUND_PROGRESS_STEPS.map((s) => s.label)} current={booking.status === 'refunded' ? 3 : 1} label="Refund progress" />
                : !['cancelled', 'quotation_rejected', 'payment_rejected'].includes(booking.status) ? <BookingSteps slim steps={PROGRESS_STEPS.map((s) => s.label)} current={booking.status === 'confirmed' ? PROGRESS_STEPS.length : progressIdx} label="Booking progress" /> : null}
              {whatToDoNow ? <div><p className="text-[15px] text-slate-700">{whatToDoNow}</p>{left ? <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Clock className="h-4 w-4" aria-hidden="true" />Price valid: {left}</p> : null}</div> : null}
            </div>
          </section>

          {booking.quotation && booking.quotation.status !== 'draft' ? (
            <div id="quote" className="scroll-mt-20"><QuotationCard
              quotation={booking.quotation}
              onAccept={handleAcceptQuotation}
              onReject={handleRejectQuotation}
            >
              {['quotation_sent', 'payment_pending', 'payment_rejected'].includes(booking.status) && !isQuotationExpired ? <CouponBox key={booking.quotation.id} bookingId={booking.id} onChange={() => fetchDetails(true)} /> : null}
            </QuotationCard></div>
          ) : null}

          {['quotation_sent', 'payment_pending'].includes(booking.status) && isQuotationExpired ? (
            <section className="card-surface p-4 sm:p-6">
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                This quotation has expired. Please contact our support team to request an updated quotation before making a payment.
              </div>
            </section>
          ) : null}

          {showPaymentSection ? (
            <section id="pay" className="card-surface scroll-mt-20 space-y-4 p-4 sm:p-6">
              <h2 className="text-lg font-bold text-ink">Payment</h2>
              <RazorpayCheckout bookingId={booking.id} quotationId={booking.quotation.id} gatewayOrderState={booking.gatewayOrderState} onUpdate={fetchDetails} onVerified={() => navigate('/customer/bookings/' + booking.id + '/payment-success')} />
            </section>
          ) : null}

          {booking.payment?.gatewayProvider === 'razorpay' && booking.payment.status === 'verified' ? (
            <PaymentSuccess booking={booking} />
          ) : null}
          {booking.payment && booking.payment.gatewayProvider !== 'razorpay' && !showPaymentSection ? (
            <section className="card-surface p-4 sm:p-6">
              <h2 className="text-lg font-bold text-ink">Payment</h2>
              {booking.payment.status === 'verified' && <div role="status" className="motion-enter mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <p className="font-semibold">Payment verified</p>
                <p>Your payment for {booking.reference} has been verified.</p>
                <p className="mt-1">{formatCurrency(booking.payment.amount, booking.payment.currency)} · {formatIndiaDateTime(booking.payment.verifiedAt || booking.payment.createdAt)} IST</p>
              </div>}
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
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
            <section className="card-surface flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-6">
              <Ticket className="h-7 w-7 shrink-0 text-emerald-700" aria-hidden="true" />
              <div className="min-w-0 flex-1"><h2 className="font-bold text-ink">Your ticket</h2><p className="text-sm text-slate-600">{booking.travelType === 'Flight' ? 'Airline PNR' : 'Ticket number'}: <span className="font-bold tabular-nums text-ink">{booking.ticket.ticketNumber || 'Issued'}</span></p>
                {booking.ticket.uploadedAt ? <p className="text-xs text-slate-600">Issued {formatDateTime(booking.ticket.uploadedAt)}</p> : null}</div>
              <button type="button" onClick={() => handleDownloadTicket(booking.ticket.id)} className="btn-primary min-h-[48px] max-sm:w-full"><Download className="h-5 w-5" aria-hidden="true" />Download ticket</button>
            </section>
          ) : booking.status === 'confirmed' ? (
            <section className="card-surface p-4 sm:p-6">
              <h2 className="text-lg font-bold text-ink">Ticket</h2>
              <p className="mt-2 text-sm text-slate-600">
                Booking confirmed. Your ticket will appear here soon.
              </p>
            </section>
          ) : null}

          {booking.refund &&
          (booking.status === 'refund_processing' ||
            booking.status === 'refunded') ? (
            <section className="card-surface space-y-4 p-4 sm:p-6">
              <h2 className="text-lg font-bold text-ink">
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
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    Refund destination locked:{' '}
                    <span className="font-semibold text-slate-900">
                      {booking.refund.refundUpiId || 'Original payment method'}
                    </span>
                  </p>
                ) : booking.payment?.gatewayProvider === 'razorpay' ? (
                  <p className="text-sm text-slate-700">Your refund will be sent to the original Razorpay payment method.</p>
                ) : (
                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <p>Use the original payment method. Alternative destinations require authorization through Refund history.</p>
                    <div className="flex flex-wrap gap-3">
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

          <section className="list-card" aria-label="What you asked for">
            {booking.passengers?.length ? (
              <details className="group" open={booking.passengers.length < 4 ? true : undefined}>
                <summary className={FOLD}><span className="flex-1">Passengers</span><ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                <ul className="divide-y divide-slate-100 px-4 pb-2 sm:px-6">
                  {booking.passengers.map((p, i) => (
                    <li key={p.id || i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5 text-sm"><span className="font-semibold text-ink">{p.fullName}</span>
                      <span className="text-slate-600">{p.age} years, <span className="capitalize">{p.gender}</span>{p.passengerType && p.passengerType !== 'adult' ? <>, <span className="capitalize">{p.passengerType}</span></> : null}{booking.travelType === 'Train' && p.berthPreference ? `, berth: ${p.berthPreference}` : ''}</span></li>
                  ))}
                </ul>
              </details>
            ) : null}
            <details className="group">
              <summary className={FOLD}><span className="flex-1">Journey details</span><ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
              <div className="space-y-4 px-4 pb-5 sm:px-6">
                <Facts rows={[
                  ['Journey date', formatDate(booking.journeyDate)], booking.returnDate ? ['Return date', formatDate(booking.returnDate)] : null,
                  ...(booking.travelType === 'Train' ? [['Booking type', booking.bookingType ? (booking.bookingType === 'tatkal' ? 'Tatkal' : 'Normal') : 'Not provided'], ['Train', booking.trainNumberOrName || 'Not provided'], ['Class', booking.trainClass || 'Not provided'], ['Boarding station', booking.boardingStation || 'Not provided']] : []),
                ]} />
                <FlightDetails title="What you asked for" rows={wishRows(booking.flight)} />
                {booking.specialRequirements ? <p className="text-sm text-slate-700"><span className="font-bold text-ink">Your note: </span>{booking.specialRequirements}</p> : null}
              </div>
            </details>
            {booking.history?.length ? (
              <details className="group">
                <summary className={FOLD}><span className="flex-1">Status history</span><ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                <ol className="mx-5 mb-5 space-y-3 border-l-2 border-slate-200 pl-4 text-sm sm:mx-7">{booking.history.map((h) => <li key={h.id}><span className="block font-semibold text-ink">{getBookingStatusMeta(h.newStatus).label}</span>{h.remarks ? <span className="block text-slate-700">{h.remarks}</span> : null}<span className="text-xs text-slate-600">{formatDateTime(h.createdAt)}</span></li>)}</ol>
              </details>
            ) : null}
          </section>

          <BookingFeedbackCard
            bookingId={booking.id}
            isEligible={booking.status === 'confirmed' && Boolean(booking.ticket)}
          />

          </div>
          <aside className="space-y-4 lg:sticky lg:top-24">
            <section className="card-surface p-4 sm:p-5" aria-labelledby="help">
              <h2 id="help" className="font-bold text-ink">Need help?</h2>
              <p className="mt-1 text-sm text-slate-600">Tell us your reference {booking.reference}.</p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {settings?.site?.whatsapp ? <a {...supportLink(settings, booking.reference)} className={HELP}><MessageCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" />WhatsApp</a> : null}
                {settings?.phone ? <a href={`tel:${settings.phone}`} className={HELP}><Phone className="h-5 w-5 text-action-700" aria-hidden="true" />Call</a> : null}
                {settings?.email ? <a href={`mailto:${settings.email}?subject=${encodeURIComponent(`Booking Help: ${booking.reference}`)}`} className={HELP}><Mail className="h-5 w-5 text-action-700" aria-hidden="true" />Email</a> : null}
              </div>
              <Link className="btn-secondary mt-2 w-full" to={`/customer/refunds?booking=${id}`}>Request refund or payment review</Link>
              <p className="mt-3 text-[13px] text-slate-600">Fares, cancellation charges and refunds follow the rules of the railway or airline and our <Link to="/refund-and-cancellation" className="font-semibold text-action-700 underline underline-offset-2">refund policy</Link>.</p>
            </section>
            {canCancel ? <button type="button" onClick={() => setCancelOpen(true)} className="flex min-h-[48px] w-full items-center justify-center rounded-xl text-sm font-bold text-red-700 hover:bg-red-50">Cancel booking</button> : null}
          </aside>
          <Sheet open={cancelOpen} title="Cancel booking?" onClose={() => { if (!cancelling) setCancelOpen(false); }}
            footer={<><button type="button" disabled={cancelling} onClick={() => setCancelOpen(false)} className="btn-secondary min-h-[48px] flex-1">Keep it</button><button type="button" disabled={cancelling} onClick={handleConfirmCancel} className="btn-primary min-h-[48px] flex-1 !bg-red-700 !text-white">{cancelling ? 'Please wait...' : 'Cancel booking'}</button></>}>
            <p className="text-slate-700">{booking.reference}: {booking.source} to {booking.destination}. This cannot be undone.</p>
            <label className="mt-4 block"><span className="field-label">Reason for cancellation (optional)</span><input type="text" value={cancelRemarks} onChange={(e) => setCancelRemarks(e.target.value)} className="field-input" /></label>
          </Sheet>
          {step ? (
            <div className="above-tabs sticky z-10 -mx-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-2.5 shadow-[0_-8px_24px_-16px_rgb(11_23_57/0.35)] sm:-mx-6 sm:px-6 lg:hidden">
              <span className="min-w-0 truncate font-display text-lg font-bold tabular-nums text-ink">{step.note}</span><button type="button" onClick={takeStep} className="btn-primary shrink-0">{step.label}</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
