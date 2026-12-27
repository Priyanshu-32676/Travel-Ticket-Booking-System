import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Download } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import PaymentInstructions from '../../components/payment/PaymentInstructions';
import PaymentUploadForm from '../../components/payment/PaymentUploadForm';
import QuotationCard from '../../components/payment/QuotationCard';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getMyBookingDetails } from '../../services/bookingService';
import { getTicketSignedUrl, respondToQuotation } from '../../services/paymentService';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function BookingDetailsPage() {
  const { id } = useParams();
  useDocumentTitle('Booking details');

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchDetails() {
    setLoading(true);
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

  async function handleQuotationRespond(quotationId, decision) {
    const { error: respondError } = await respondToQuotation({
      bookingId: id,
      quotationId,
      decision,
    });
    if (respondError) {
      toast.error(respondError);
      return;
    }
    toast.success(
      decision === 'accept' ? 'Quotation accepted.' : 'Quotation rejected.'
    );
    fetchDetails();
  }

  async function handleDownloadTicket(ticketPath) {
    const { url, error: urlError } = await getTicketSignedUrl(ticketPath);
    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket right now.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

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
          <section className="card-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Reference
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {booking.reference}
                </p>
              </div>
              {booking.status ? <StatusBadge label={booking.status} /> : null}
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">Travel type</dt>
                <dd className="mt-0.5 capitalize text-slate-900">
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
                <dt className="text-xs font-medium text-slate-500">Journey date</dt>
                <dd className="mt-0.5 text-slate-900">
                  {formatDate(booking.journeyDate)}
                </dd>
              </div>
            </dl>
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
                    <span className="text-slate-600">
                      {p.age} yrs · {p.gender} · {p.passengerType}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {booking.quotation ? (
            <QuotationCard
              quotation={booking.quotation}
              onRespond={handleQuotationRespond}
            />
          ) : null}

          {booking.quotation?.status === 'accepted' ? (
            <section className="card-surface space-y-5 p-6">
              <h2 className="text-lg font-semibold text-slate-900">Payment</h2>
              <PaymentInstructions
                amount={booking.quotation.totalAmount}
                currency={booking.quotation.currency}
              />
              {!booking.payment ? (
                <PaymentUploadForm
                  bookingId={booking.id}
                  onSubmitted={fetchDetails}
                />
              ) : (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
                  <p className="font-medium text-slate-900">
                    UTR: {booking.payment.utrNumber}
                  </p>
                  {booking.payment.status ? (
                    <p className="mt-1 text-slate-600">
                      Status: {booking.payment.status}
                    </p>
                  ) : null}
                  {booking.payment.rejectionReason ? (
                    <p className="mt-1 text-red-700">
                      Reason: {booking.payment.rejectionReason}
                    </p>
                  ) : null}
                </div>
              )}
            </section>
          ) : null}

          {booking.ticket ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Ticket</h2>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    Ticket number: {booking.ticket.ticketNumber}
                  </p>
                  {booking.ticket.uploadedAt ? (
                    <p className="text-xs text-slate-500">
                      Uploaded: {formatDateTime(booking.ticket.uploadedAt)}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTicket(booking.ticket.filePath)}
                  className="btn-primary"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download ticket</span>
                </button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
