import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getAdminReports } from '../../services/adminService';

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
          Booking volume, payment verification, and revenue summaries.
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
    </div>
  );
}
