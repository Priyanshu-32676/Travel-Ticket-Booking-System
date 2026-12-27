import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminActivityLogs } from '../../services/adminService';
import { formatDateTime } from '../../utils/formatters';

export default function AdminActivityLogsPage() {
  useDocumentTitle('Activity logs');
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadLogs() {
    setLoading(true);
    setError('');
    const result = await listAdminActivityLogs();
    if (result.error) {
      setError(result.error);
      setLogs([]);
    } else {
      setLogs(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Activity logs</h1>
        <p className="mt-1 text-sm text-slate-600">
          Audit trail of booking, quotation, payment, and ticket actions.
        </p>
      </div>

      {loading ? <LoadingState label="Loading activity logs..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadLogs} />
      ) : null}
      {!loading && !error && logs.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No activity logs"
          description="Admin and system actions will appear here."
        />
      ) : null}

      {!loading && !error && logs.length > 0 ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Action</th>
                <th scope="col" className="px-4 py-3">Actor</th>
                <th scope="col" className="px-4 py-3">Target</th>
                <th scope="col" className="px-4 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{log.actor}</td>
                  <td className="px-4 py-3 text-slate-700">{log.target}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDateTime(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
