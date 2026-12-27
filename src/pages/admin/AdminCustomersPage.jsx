import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminCustomers } from '../../services/adminService';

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
        <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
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
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Name</th>
                <th scope="col" className="px-4 py-3">Email</th>
                <th scope="col" className="px-4 py-3">Phone</th>
                <th scope="col" className="px-4 py-3">Bookings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {c.fullName}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{c.email}</td>
                  <td className="px-4 py-3 text-slate-700">{c.phone}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {c.bookingCount ?? 0}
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
