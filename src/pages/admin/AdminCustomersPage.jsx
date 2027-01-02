import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { Avatar } from '../../components/ridemate/ui';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminCustomers } from '../../services/adminService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

export default function AdminCustomersPage() {
  useDocumentTitle('Customers');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadCustomers() {
    setLoading(true);
    setError('');
    const result = await listAdminCustomers();
    if (result.error) {
      setError(result.error);
      setCustomers([]);
    } else {
      setCustomers(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadCustomers();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-ink">Customers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Registered customers and their booking history.
        </p>
      </div>

      {loading ? <LoadingState label="Loading customers..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadCustomers} />
      ) : null}
      {!loading && !error && customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Registered customers will appear here."
        />
      ) : null}

      {!loading && !error && customers.length > 0 ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {customers.map((c) => (
            <div key={c.id} className="card-surface space-y-3 p-5 text-sm">
              <div className="flex items-center gap-3">
                <Avatar name={c.fullName} className="h-12 w-12" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-slate-900">{c.fullName}</p>
                  <p className="text-xs text-slate-600">
                    {c.phone || 'No phone'} · Joined {formatDate(c.createdAt)}
                  </p>
                </div>
                <span className="a-tag">
                  {c.bookingCount} bookings
                </span>
              </div>

              {c.bookings.length > 0 ? (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50">
                  {c.bookings.map((b) => {
                    const meta = getBookingStatusMeta(b.status);
                    return (
                      <li
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <Link
                          to={`/admin/bookings/${b.id}`}
                          className="font-medium text-brand-800 hover:underline"
                        >
                          {b.reference} ({b.travelType})
                        </Link>
                        <StatusBadge label={meta.label} variant={meta.variant} />
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
