import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, Ticket, Upload } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  confirmBooking,
  getAdminSignedUrl,
  listAdminTickets,
} from '../../services/adminService';
import { formatDateTime } from '../../utils/formatters';

export default function AdminTicketsPage() {
  useDocumentTitle('Tickets');

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [bookingReference, setBookingReference] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [file, setFile] = useState(null);

  // Ticket storage upload path format and insert policy are not yet specified
  // in the backend docs, so direct upload submission remains disabled.
  const uploadReady = false;

  async function loadTickets() {
    setLoading(true);
    setError('');
    const result = await listAdminTickets();
    if (result.error) {
      setError(result.error);
      setTickets([]);
    } else {
      setTickets(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadTickets();
  }, []);

  async function handleDownload(filePath) {
    const { url, error: urlError } = await getAdminSignedUrl(
      'confirmed-tickets',
      filePath
    );
    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleConfirmBooking(bookingId) {
    const { error: confirmError } = await confirmBooking(bookingId);
    if (confirmError) {
      toast.error(confirmError);
      return;
    }
    toast.success('Booking confirmed.');
    loadTickets();
  }

  function handleSubmit(e) {
    e.preventDefault();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tickets</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review uploaded tickets and confirm bookings.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">Upload ticket</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="t-ref" className="field-label">
              Booking reference <span aria-hidden="true">*</span>
            </label>
            <input
              id="t-ref"
              type="text"
              required
              value={bookingReference}
              onChange={(e) => setBookingReference(e.target.value)}
              className="field-input"
            />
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
        </div>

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
          {file ? (
            <p className="mt-1 text-xs text-slate-500">Selected: {file.name}</p>
          ) : null}
        </div>

        <button type="submit" disabled={!uploadReady} className="btn-primary">
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Upload ticket</span>
        </button>
      </form>

      {loading ? <LoadingState label="Loading tickets..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadTickets} />
      ) : null}
      {!loading && !error && tickets.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No tickets uploaded"
          description="Uploaded customer tickets will appear here."
        />
      ) : null}

      {!loading && !error && tickets.length > 0 ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Booking</th>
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
                    {t.ticketNumber || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDateTime(t.uploadedAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleDownload(t.filePath)}
                        className="inline-flex items-center gap-1 font-medium text-brand-800 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </button>
                      {t.bookingStatus === 'booking_in_progress' ? (
                        <button
                          type="button"
                          onClick={() => handleConfirmBooking(t.bookingId)}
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
    </div>
  );
}
