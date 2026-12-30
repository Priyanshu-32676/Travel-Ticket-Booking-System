import PaymentMonitoring from '../../components/payment/PaymentMonitoring';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Inbox, Ticket } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import AdminAnnouncementForm from '../../components/announcements/AdminAnnouncementForm';
import RailRadarUsageCard from '../../components/train/RailRadarUsageCard';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminDashboardStats,
  listAdminFeedback,
} from '../../services/adminService';
import { getFeedbackRatingMeta } from '../../utils/feedback';
import { formatDateTime } from '../../utils/formatters';

const STAT_CARDS = [
  { key: 'totalBookings', label: 'Total bookings' },
  { key: 'pendingRequests', label: 'Pending requests' },
  { key: 'quotationsSent', label: 'Quotations sent' },
  { key: 'confirmedBookings', label: 'Confirmed bookings' },
];

export default function AdminDashboardPage() {
  useDocumentTitle('Admin dashboard');
  const { user } = useAuth();
  const adminName = user?.user_metadata?.full_name || '';
  const [stats, setStats] = useState(null);
  const [recentFeedback, setRecentFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadStats() {
    setLoading(true);
    setError('');
    const [result, feedbackResult] = await Promise.all([
      getAdminDashboardStats(),
      listAdminFeedback({ limit: 3 }),
    ]);
    if (result.error) {
      setError(result.error);
    } else {
      setStats(result.data);
    }
    setRecentFeedback(feedbackResult.data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadStats();
  }, []);

  const needsActionItems = stats
    ? [
        {
          label: 'New requests',
          count: stats.newRequests ?? 0,
          to: '/admin/requests',
          icon: Inbox,
        },
        {
          label: 'Under review',
          count: stats.underReview ?? 0,
          to: '/admin/bookings?status=under_review',
          icon: Inbox,
        },
        {
          label: 'Bookings needing tickets',
          count: stats.ticketsNeeded ?? 0,
          to: '/admin/tickets?filter=needs_ticket',
          icon: Ticket,
        },
      ]
    : [];

  return (
    <div className="animate-page-fade space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-700">
          Welcome, Admin{adminName ? ` — ${adminName}` : ''}
        </p>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review items that need action and track overall booking activity.
        </p>
      </div>

      {loading ? <LoadingState label="Loading dashboard..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadStats} />
      ) : null}

      {!loading && !error && stats ? (
        <>
          <section aria-labelledby="needs-action-heading" className="space-y-3">
            <h2
              id="needs-action-heading"
              className="text-base font-semibold text-slate-900"
            >
              Needs action
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {needsActionItems.map(({ label, count, to, icon: Icon }) => (
                <Link
                  key={label}
                  to={to}
                  className="card-surface flex items-center justify-between gap-4 p-5 transition-colors hover:border-brand-600"
                >
                  <div className="flex items-center gap-3">
                    <div className="rounded-md bg-action-50 p-2.5 text-action-600">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-700">
                        {label}
                      </p>
                      <p className="text-2xl font-bold text-slate-900">
                        {count}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>

          <section aria-labelledby="overview-stats-heading" className="space-y-3">
            <h2
              id="overview-stats-heading"
              className="text-base font-semibold text-slate-900"
            >
              Overview
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STAT_CARDS.map(({ key, label }) => (
                <div key={key} className="card-surface p-5">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {label}
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {stats[key] ?? 0}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <PaymentMonitoring />
          <section aria-labelledby="latest-feedback-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="latest-feedback-heading"
                className="text-base font-semibold text-slate-900"
              >
                Latest feedback
              </h2>
              <Link
                to="/admin/feedback"
                className="text-sm font-medium text-brand-800 hover:underline"
              >
                View all
              </Link>
            </div>
            {recentFeedback.length === 0 ? (
              <div className="card-surface p-5 text-sm text-slate-600">
                No customer ratings submitted yet.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                {recentFeedback.map((item) => {
                  const meta = getFeedbackRatingMeta(item.rating);
                  return (
                    <div
                      key={item.bookingId}
                      className="card-surface space-y-2 p-5 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <span aria-hidden="true">{meta?.emoji}</span>
                          <span>{item.rating} / 5</span>
                        </span>
                        <Link
                          to={`/admin/bookings/${item.bookingId}`}
                          className="text-xs font-medium text-brand-800 hover:underline"
                        >
                          {item.bookingReference || 'Booking'}
                        </Link>
                      </div>
                      <p className="font-medium text-slate-800">
                        {item.customerName || 'Customer'}
                      </p>
                      {item.comment ? (
                        <p className="line-clamp-2 text-slate-600">
                          {item.comment}
                        </p>
                      ) : null}
                      <p className="text-xs text-slate-500">
                        {formatDateTime(item.createdAt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
      <details className="card-surface p-4">
        <summary className="cursor-pointer font-semibold text-slate-900">Customer announcements</summary>
        <div className="mt-4"><AdminAnnouncementForm /></div>
      </details>
      <RailRadarUsageCard />
    </div>
  );
}
