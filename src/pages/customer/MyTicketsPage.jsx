import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import PageTop from '../../components/look/PageTop';
import Photo from '../../components/look/Photo';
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
      <PageTop title="My tickets" text="Show the ticket on your phone when you travel, with your ID." photo="train" />
      {loading ? <div role="status" aria-label="Loading tickets" className="grid gap-4 lg:grid-cols-2"><div className="skeleton h-52 rounded-2xl" /><div className="skeleton h-52 rounded-2xl max-lg:hidden" /></div> : null}
      {!loading && error ? <ErrorState message={error} onRetry={fetchTickets} /> : null}
      {!loading && !error && !tickets.length ? (
        <EmptyState art="train" title="No tickets issued yet" description="Your ticket appears here as soon as our team has booked it." action={<Link to="/customer/bookings" className="btn-secondary">View my bookings</Link>} />
      ) : null}
      {!loading && !error && tickets.length ? (
        <ul className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((t) => (
            <li key={t.id} className="v-pass is-ticket">
              <div className="v-pass-main">
                <p className="v-over">{[t.travelType, t.bookingReference].filter(Boolean).join(', ')}</p>
                <p className="v-pass-time">{t.journeyDate ? formatDate(t.journeyDate).replace(/ \d{4}$/, '') : 'Ticket'}{t.journeyDate ? <small>{t.journeyDate.slice(0, 4)}</small> : null}</p>
                <h2 className="v-legs"><span className="block">{t.source}</span><span className="sr-only"> to </span><span className="block">{t.destination}</span></h2>
                <span aria-hidden="true" className="v-pass-art"><Photo type={t.travelType.toLowerCase() || 'train'} /></span>
              </div>
              <div className="v-pass-tear" aria-hidden="true" />
              <div className="p-5 pt-4">
                <div>
                  <dl><dt className="text-[13px] font-semibold text-slate-600">PNR / ticket</dt><dd className="v-pnr">{t.ticketNumber || 'In the file'}</dd></dl>
                </div>
                <button type="button" disabled={downloadingId === t.id} onClick={() => handleDownload(t)} className="btn-primary mt-4 min-h-[50px] w-full"><Download className="h-5 w-5" aria-hidden="true" />{downloadingId === t.id ? 'Preparing...' : 'Download ticket'}</button>
                {t.uploadedAt ? <p className="mt-2.5 text-center text-xs text-slate-600">Issued {formatDateTime(t.uploadedAt)}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
