import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CreditCard, Inbox, Ticket } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getAdminDashboardStats } from '../../services/adminService';

const STAT_CARDS = [
  { key: 'totalBookings', label: 'Total bookings' },
  { key: 'pendingRequests', label: 'Pending requests' },
  { key: 'quotationsSent', label: 'Quotations sent' },
  { key: 'paymentsToVerify', label: 'Payments to verify' },
  { key: 'confirmedBookings', label: 'Confirmed bookings' },
];

export default function AdminDashboardPage() {
  useDocumentTitle('Admin dashboard');
  const { user } = useAuth();
  const adminName = user?.user_metadata?.full_name || '';
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadStats() {
    setLoading(true);
    setError('');
    const result = await getAdminDashboardStats();
    if (result.error) {
      setError(result.error);
    } else {
      setStats(result.data);
    }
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
          label: 'Payments to verify',
          count: stats.paymentsToVerify ?? 0,
          to: '/admin/payments?filter=needs_action',
          icon: CreditCard,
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
    <div className="space-y-8">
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
            <div className="grid gap-4 sm:grid-cols-3">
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
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
        </>
      ) : null}
    </div>
  );
}
