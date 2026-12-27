import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download, Ticket } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getConfirmedTicketSignedUrl,
  listMyTickets,
} from '../../services/ticketService';
import { formatDate, formatDateTime } from '../../utils/formatters';

export default function MyTicketsPage() {
  useDocumentTitle('My tickets');

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  async function fetchTickets() {
    setLoading(true);
    setError('');
    const result = await listMyTickets();
    if (result.error) {
      setError(result.error);
      setTickets([]);
    } else {
      setTickets(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchTickets();
  }, []);

  async function handleDownload(ticket) {
    setDownloadingId(ticket.id);
    const { url, error: urlError } = await getConfirmedTicketSignedUrl(
      ticket.filePath
    );
    setDownloadingId(null);

    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket right now.');
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My tickets</h1>
        <p className="mt-1 text-sm text-slate-600">
          Download your issued tickets using secure links once payment is verified.
        </p>
      </div>

      {loading ? <LoadingState label="Loading tickets..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={fetchTickets} />
      ) : null}

      {!loading && !error && tickets.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No tickets issued yet"
          description="When your payment is verified and your ticket is uploaded by the agency, it will appear here for download."
          action={
            <Link to="/customer/bookings" className="btn-secondary">
              View my bookings
            </Link>
          }
        />
      ) : null}

      {!loading && !error && tickets.length > 0 ? (
        <div className="grid gap-4">
          {tickets.map((ticket) => (
            <div
              key={ticket.id}
              className="card-surface flex flex-wrap items-center justify-between gap-4 p-5 text-sm"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    {ticket.bookingReference}
                  </span>
                  {ticket.ticketNumber ? (
                    <span className="text-slate-600">
                      · Ticket #{ticket.ticketNumber}
                    </span>
                  ) : null}
                </div>
                <p className="text-slate-700">
                  {ticket.source} to {ticket.destination}
                  {ticket.journeyDate ? ` · ${formatDate(ticket.journeyDate)}` : ''}
                </p>
                {ticket.uploadedAt ? (
                  <p className="text-xs text-slate-500">
                    Uploaded: {formatDateTime(ticket.uploadedAt)}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                disabled={downloadingId === ticket.id}
                onClick={() => handleDownload(ticket)}
                className="btn-primary"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {downloadingId === ticket.id
                    ? 'Preparing...'
                    : 'Download ticket'}
                </span>
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
