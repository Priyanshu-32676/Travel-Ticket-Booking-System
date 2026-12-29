import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, FileText, PlusCircle } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import CustomerAnnouncement from '../../components/announcements/CustomerAnnouncement';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCustomerDashboardData } from '../../services/bookingService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

export default function CustomerDashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const customerName = user?.user_metadata?.full_name || '';

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    const result = await getCustomerDashboardData();
    if (result.error) {
      setError(result.error);
      setDashboard(null);
    } else {
      setDashboard(result.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-brand-700">
            Welcome{customerName ? `, ${customerName}` : ''}
          </p>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Overview of your booking requests, pending payments, and issued tickets.
          </p>
        </div>
        <Link to="/customer/bookings/new" className="btn-primary">
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>New booking</span>
        </Link>
      </div>

      <CustomerAnnouncement />

      {loading ? <LoadingState label="Loading dashboard..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : null}

      {!loading && !error && dashboard ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card-surface p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total bookings
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.totalBookings}
              </p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Pending bookings
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.pendingBookings}
              </p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Confirmed bookings
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.confirmedBookings}
              </p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Pending payments
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.pendingPayments}
              </p>
            </div>
          </div>

          <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div className="flex items-center gap-2 text-slate-700">
              <Bell className="h-4 w-4 text-brand-800" aria-hidden="true" />
              <span>
                Unread notifications:{' '}
                <strong className="text-slate-900">
                  {dashboard.unreadNotifications}
                </strong>
              </span>
            </div>
            <Link
              to="/customer/notifications"
              className="font-medium text-brand-800 hover:underline"
            >
              View notifications
            </Link>
          </div>

          {dashboard.recentBookings.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No recent booking activity"
              description="Start a new booking request to receive a quotation from the agency."
              action={
                <Link to="/customer/bookings/new" className="btn-primary">
                  Send booking request
                </Link>
              }
            />
          ) : (
            <section className="card-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">
                  Recent bookings
                </h2>
                <Link
                  to="/customer/bookings"
                  className="text-sm font-medium text-brand-800 hover:underline"
                >
                  View all
                </Link>
              </div>
              <ul className="mt-4 divide-y divide-slate-200">
                {dashboard.recentBookings.map((item) => {
                  const statusMeta = getBookingStatusMeta(item.status);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <Link
                          to={`/customer/bookings/${item.id}`}
                          className="font-semibold text-brand-900 hover:underline"
                        >
                          {item.reference}
                        </Link>
                        <p className="text-slate-600">
                          {item.travelType} · {item.source} to {item.destination} ·{' '}
                          {formatDate(item.journeyDate)}
                        </p>
                      </div>
                      <StatusBadge
                        label={statusMeta.label}
                        variant={statusMeta.variant}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
