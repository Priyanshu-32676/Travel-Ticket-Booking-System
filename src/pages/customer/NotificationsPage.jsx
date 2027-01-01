import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bell, IndianRupee, RefreshCw, Ticket } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  listNotifications,
  markNotificationRead,
} from '../../services/notificationService';
import { formatDateTime } from '../../utils/formatters';

// A picture for what the notice is about. The first match counts.
const ICONS = [[/refund/i, RefreshCw], [/ticket|confirmed/i, Ticket], [/quot|price|pay/i, IndianRupee]];

export default function NotificationsPage() {
  useDocumentTitle('Notifications');

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchNotifications() {
    setLoading(true);
    setError('');
    const result = await listNotifications();
    if (result.error) {
      setError(result.error);
      setNotifications([]);
    } else {
      setNotifications(result.data || []);
      setUnreadCount(result.unreadCount || 0);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchNotifications();
  }, []);

  async function handleMarkRead(id) {
    const { error: markError } = await markNotificationRead(id);
    if (markError) {
      toast.error(markError);
      return;
    }
    fetchNotifications();
  }

  return (
    <div className="mx-auto max-w-3xl md:space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="page-title">Notifications</h1>{unreadCount > 0 ? <p className="text-sm font-semibold text-slate-600 max-md:pb-3">{unreadCount} new</p> : null}</div>
      {loading ? <div role="status" aria-label="Loading notifications" className="skeleton h-60 rounded-2xl" /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={fetchNotifications} /> : null}
      {!loading && !error && !notifications.length ? <EmptyState icon={Bell} title="Nothing new" description="Prices, payments and tickets: we tell you here when something changes." /> : null}
      {!loading && !error && notifications.length ? (
        <ul className="list-card">
          {notifications.map((n) => {
            const Icon = ICONS.find(([test]) => test.test(`${n.title} ${n.message ?? ''}`))?.[1] ?? Bell;
            const body = (
              <>
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-action-700" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="flex items-start gap-2"><span className={`min-w-0 flex-1 text-ink ${n.isRead ? 'font-semibold' : 'font-extrabold'}`}>{n.title}{n.isRead ? null : <span className="sr-only"> (new)</span>}</span>{n.isRead ? null : <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-action-700" />}</span>
                  {n.message ? <span className="mt-0.5 block text-sm text-slate-600">{n.message}</span> : null}
                  {n.createdAt ? <time dateTime={n.createdAt} className="mt-1 block text-xs text-slate-600">{formatDateTime(n.createdAt)}</time> : null}</span>
              </>
            );
            const row = `flex w-full gap-3.5 px-4 py-4 text-left sm:px-5 ${n.isRead ? '' : 'bg-orange-50/60'}`;
            const seen = () => { if (!n.isRead) handleMarkRead(n.id); };
            return <li key={n.id}>{n.bookingId ? <Link to={`/customer/bookings/${n.bookingId}`} onClick={seen} className={`${row} hover:bg-slate-50`}>{body}</Link> : n.isRead ? <div className={row}>{body}</div> : <button type="button" onClick={seen} aria-label={`Mark as read: ${n.title}`} className={`${row} hover:bg-slate-50`}>{body}</button>}</li>;
          })}
        </ul>
      ) : null}
    </div>
  );
}
