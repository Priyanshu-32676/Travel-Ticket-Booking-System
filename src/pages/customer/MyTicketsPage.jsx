import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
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
      ticket.id
    );
    setDownloadingId(null);

    if (urlError || !url) {
      toast.error(urlError || 'Unable to download ticket right now.');
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-5">
      <h1 className="page-title">My tickets</h1>
      {loading ? <div role="status" aria-label="Loading tickets" className="grid gap-4 lg:grid-cols-2"><div className="skeleton h-52 rounded-2xl" /><div className="skeleton h-52 rounded-2xl max-lg:hidden" /></div> : null}
      {!loading && error ? <ErrorState message={error} onRetry={fetchTickets} /> : null}
      {!loading && !error && !tickets.length ? (
        <EmptyState art="train" title="No tickets issued yet" description="Your ticket appears here as soon as our team has booked it." action={<Link to="/customer/bookings" className="btn-secondary">View my bookings</Link>} />
      ) : null}
      {!loading && !error && tickets.length ? (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {tickets.map((t) => (
            <li key={t.id} className="tear">
              <div className="p-5">
                <p className="text-[13px] font-semibold text-slate-600">{t.journeyDate ? formatDate(t.journeyDate) : t.bookingReference}</p>
                <h2 className="journey-way mt-2.5 text-lg"><span className="block">{t.source}</span><span className="sr-only"> to </span><span className="block">{t.destination}</span></h2>
              </div>
              <div className="tear-line" aria-hidden="true" />
              <div className="p-5 pt-4">
                <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">{[t.ticketNumber ? ['PNR / ticket', t.ticketNumber] : null, ['Booking', t.bookingReference]].filter(Boolean).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className="font-extrabold tabular-nums text-ink">{v}</dd></div>)}</dl>
                <button type="button" disabled={downloadingId === t.id} onClick={() => handleDownload(t)} className="btn-primary mt-4 min-h-[48px] w-full"><Download className="h-5 w-5" aria-hidden="true" />{downloadingId === t.id ? 'Preparing...' : 'Download ticket'}</button>
                {t.uploadedAt ? <p className="mt-2.5 text-center text-xs text-slate-600">Issued {formatDateTime(t.uploadedAt)}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
