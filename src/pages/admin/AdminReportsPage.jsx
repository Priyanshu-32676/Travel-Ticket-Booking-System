import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getAdminReports } from '../../services/adminService';
import { formatCurrency, getBookingStatusMeta } from '../../utils/formatters';

export default function AdminReportsPage() {
  useDocumentTitle('Reports');
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadReports() {
    setLoading(true);
    setError('');
    const result = await getAdminReports();
    if (result.error) {
      setError(result.error);
      setReports(null);
    } else {
      setReports(result.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadReports();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
        <p className="mt-1 text-sm text-slate-600">
          Booking volume and verified payment summaries.
        </p>
      </div>

      {loading ? <LoadingState label="Loading reports..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadReports} />
      ) : null}
      {!loading && !error && !reports ? (
        <EmptyState
          icon={BarChart3}
          title="No report data"
          description="Operational reports will appear here once booking data is available."
        />
      ) : null}

      {!loading && !error && reports ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card-surface p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Bookings by travel type
            </h2>
            <ul className="mt-4 divide-y divide-slate-200 text-sm">
              {Object.entries(reports.byTravelType).map(([type, count]) => (
                <li
                  key={type}
                  className="flex items-center justify-between py-2"
                >
                  <span className="text-slate-700">{type}</span>
                  <span className="font-semibold text-slate-900">{count}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card-surface p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Verified payment totals
            </h2>
            {Object.keys(reports.verifiedTotals).length === 0 ? (
              <p className="mt-4 text-sm text-slate-600">
                No verified payments recorded yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-200 text-sm">
                {Object.entries(reports.verifiedTotals).map(([cur, total]) => (
                  <li
                    key={cur}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="text-slate-700">{cur}</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(total, cur)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card-surface p-6 lg:col-span-2">
            <h2 className="text-base font-semibold text-slate-900">
              Bookings by status
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(reports.byStatus).map(([status, count]) => (
                <li
                  key={status}
                  className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                >
                  <p className="text-xs text-slate-500">
                    {getBookingStatusMeta(status).label}
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {count}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
    </div>
  );
}
