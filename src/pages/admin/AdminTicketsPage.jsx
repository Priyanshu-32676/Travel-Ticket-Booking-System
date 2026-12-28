import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download, FileText, Ticket, Upload } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  confirmBooking,
  getTicketSignedUrlForAdmin,
  listAdminTickets,
  uploadConfirmedTicket,
} from '../../services/adminService';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function AdminTicketsPage() {
  useDocumentTitle('Tickets');
  const [searchParams] = useSearchParams();
  const needsTicketOnly = searchParams.get('filter') === 'needs_ticket';

  const [tickets, setTickets] = useState([]);
  const [pendingBookings, setPendingBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [actualTicketCost, setActualTicketCost] = useState('');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [confirmBookingId, setConfirmBookingId] = useState(null);
  const [confirming, setConfirming] = useState(false);

  async function loadTickets() {
    setLoading(true);
    setError('');
    const result = await listAdminTickets();
    if (result.error) {
      setError(result.error);
      setTickets([]);
      setPendingBookings([]);
    } else {
      setTickets(result.data || []);
      setPendingBookings(result.pendingTicketBookings || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadTickets();
  }, []);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const selectedBooking = pendingBookings.find(
    (b) => b.id === selectedBookingId
  );

  async function handleDownload(ticketId) {
    const { url, error: urlError } = await getTicketSignedUrlForAdmin(ticketId);
    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleConfirmBooking() {
    if (!confirmBookingId) return;
    setConfirming(true);
    const { error: confirmError } = await confirmBooking(confirmBookingId);
    setConfirming(false);
    setConfirmBookingId(null);
    if (confirmError) {
      toast.error(confirmError);
      return;
    }
    toast.success('Booking confirmed.');
    loadTickets();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (uploading) return;

    if (!selectedBookingId || !file || actualTicketCost === '') {
      toast.error('Select a booking, enter actual ticket cost, and choose a file.');
      return;
    }

    setUploading(true);
    const { error: uploadError } = await uploadConfirmedTicket({
      bookingId: selectedBookingId,
      ticketNumber,
      actualTicketCost,
      file,
    });
    setUploading(false);

    if (uploadError) {
      toast.error(uploadError);
      return;
    }

    toast.success('Ticket uploaded.');
    setSelectedBookingId('');
    setTicketNumber('');
    setActualTicketCost('');
    setFile(null);
    loadTickets();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {needsTicketOnly ? 'Bookings needing tickets' : 'Tickets'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload issued tickets, preview before submitting, and confirm bookings.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Upload ticket
        </h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="t-booking" className="field-label">
              Booking <span aria-hidden="true">*</span>
            </label>
            <select
              id="t-booking"
              required
              value={selectedBookingId}
              onChange={(e) => setSelectedBookingId(e.target.value)}
              className="field-input"
            >
              <option value="">Select booking</option>
              {pendingBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingReference} — {b.customerName || 'Customer'} ({b.source}{' '}
                  to {b.destination})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="t-number" className="field-label">
              Ticket number / PNR
            </label>
            <input
              id="t-number"
              type="text"
              value={ticketNumber}
              onChange={(e) => setTicketNumber(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="t-cost" className="field-label">
              Actual ticket cost (₹) <span aria-hidden="true">*</span>
            </label>
            <input
              id="t-cost"
              type="number"
              min="0"
              step="0.01"
              required
              value={actualTicketCost}
              onChange={(e) => setActualTicketCost(e.target.value)}
              className="field-input"
            />
          </div>
        </div>

        {selectedBooking ? (
          <dl
            className={`grid gap-x-6 gap-y-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 ${
              selectedBooking.travelType === 'Train'
                ? 'lg:grid-cols-5'
                : 'lg:grid-cols-4'
            }`}
          >
            <div>
              <dt className="text-xs font-medium text-slate-500">Customer</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {selectedBooking.customerName || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Reference</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {selectedBooking.bookingReference}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Route</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {selectedBooking.source} to {selectedBooking.destination}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">
                Journey date
              </dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatDate(selectedBooking.journeyDate)}
              </dd>
            </div>
            {selectedBooking.travelType === 'Train' ? (
              <div>
                <dt className="text-xs font-medium text-slate-500">Class</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {selectedBooking.trainClass || 'Not provided'}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <div>
          <label htmlFor="t-file" className="field-label">
            Ticket file (PDF or image, up to 20 MB){' '}
            <span aria-hidden="true">*</span>
          </label>
          <input
            id="t-file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            required
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
        </div>

        {file ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-medium text-slate-600">
              File preview: {file.name} ({Math.round(file.size / 1024)} KB)
            </p>
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected ticket preview"
                className="max-h-56 rounded border border-slate-200 bg-white object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <FileText className="h-4 w-4 text-brand-800" aria-hidden="true" />
                <span>{file.name}</span>
              </div>
            )}
          </div>
        ) : null}

        <button type="submit" disabled={uploading} className="btn-primary">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{uploading ? 'Uploading...' : 'Upload ticket'}</span>
        </button>
      </form>

      {loading ? <LoadingState label="Loading tickets..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadTickets} />
      ) : null}

      {!loading && !error && !needsTicketOnly && tickets.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No tickets uploaded"
          description="Uploaded customer tickets will appear here."
        />
      ) : null}

      {!loading && !error && needsTicketOnly && pendingBookings.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No bookings waiting for tickets"
          description="Confirmed or in-progress bookings without tickets will appear here."
        />
      ) : null}

      {!loading && !error && !needsTicketOnly && tickets.length > 0 ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Booking</th>
                <th scope="col" className="px-4 py-3">Customer</th>
                <th scope="col" className="px-4 py-3">Route &amp; Date</th>
                <th scope="col" className="px-4 py-3">Ticket number</th>
                <th scope="col" className="px-4 py-3">Uploaded</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {t.bookingReference}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {t.customerName || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {t.source} to {t.destination}
                    {t.journeyDate ? ` · ${formatDate(t.journeyDate)}` : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {t.ticketNumber || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDateTime(t.uploadedAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleDownload(t.id)}
                        className="inline-flex items-center gap-1 font-medium text-brand-800 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </button>
                      {t.bookingStatus === 'booking_in_progress' ? (
                        <button
                          type="button"
                          onClick={() => setConfirmBookingId(t.bookingId)}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          Confirm booking
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmBookingId)}
        title="Confirm booking?"
        message="Confirm marking this booking as confirmed."
        confirmLabel="Confirm booking"
        onConfirm={handleConfirmBooking}
        onCancel={() => setConfirmBookingId(null)}
        busy={confirming}
      />
    </div>
  );
}
