import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bell, CheckCheck } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService';
import { formatDateTime } from '../../utils/formatters';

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

  async function handleMarkAllRead() {
    const { error: markError } = await markAllNotificationsRead();
    if (markError) {
      toast.error(markError);
      return;
    }
    fetchNotifications();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Updates on your booking requests, quotations, and tickets.
          </p>
        </div>

        {unreadCount > 0 ? (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="btn-secondary"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark all as read</span>
          </button>
        ) : null}
      </div>

      {loading ? <LoadingState label="Loading notifications..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={fetchNotifications} />
      ) : null}
      {!loading && !error && notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications"
          description="Updates about your bookings and payments will appear here."
        />
      ) : null}

      {!loading && !error && notifications.length > 0 ? (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {notifications.map((item) => (
            <li
              key={item.id}
              className={`flex flex-wrap items-start justify-between gap-3 p-4 ${
                item.isRead ? 'bg-white' : 'bg-brand-50/40'
              }`}
            >
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">
                  {item.title}
                </p>
                {item.message ? (
                  <p className="text-sm text-slate-600">{item.message}</p>
                ) : null}
                {item.createdAt ? (
                  <p className="text-xs text-slate-500">
                    {formatDateTime(item.createdAt)}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {item.bookingId ? (
                  <Link
                    to={`/customer/bookings/${item.bookingId}`}
                    className="btn-secondary"
                  >
                    View booking
                  </Link>
                ) : null}
                {!item.isRead ? (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(item.id)}
                    className="btn-secondary"
                  >
                    Mark as read
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
