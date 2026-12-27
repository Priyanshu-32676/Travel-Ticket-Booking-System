import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Summary of booking requests, quotations, payment checks, and confirmed tickets.
          </p>
        </div>
        <Link to="/admin/bookings" className="btn-primary">
          Review bookings
        </Link>
      </div>

      {loading ? <LoadingState label="Loading dashboard..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadStats} />
      ) : null}

      {!loading && !error && stats ? (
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
      ) : null}
    </div>
  );
}
