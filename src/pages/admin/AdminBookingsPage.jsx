import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Search } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminBookings } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';

export default function AdminBookingsPage() {
  useDocumentTitle('Bookings');

  const [search, setSearch] = useState('');
  const [travelType, setTravelType] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('tatkal_first');
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadBookings() {
    setLoading(true);
    setError('');
    const result = await listAdminBookings({
      search,
      travelType,
      sort: priorityFilter,
    });
    if (result.error) {
      setError(result.error);
      setBookings([]);
    } else {
      setBookings(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadBookings();
  }, [travelType, priorityFilter]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    loadBookings();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tatkal requests are prioritized first by journey date.
        </p>
      </div>

      <search>
        <form
          onSubmit={handleSearchSubmit}
          className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="sm:col-span-2">
            <label htmlFor="admin-bookings-search" className="field-label">
              Search reference, customer, or route
            </label>
            <div className="flex gap-2">
              <input
                id="admin-bookings-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Reference, name, or station"
                className="field-input"
              />
              <button type="submit" className="btn-secondary shrink-0">
                <Search className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Search</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="admin-bookings-type" className="field-label">
              Travel type
            </label>
            <select
              id="admin-bookings-type"
              value={travelType}
              onChange={(e) => setTravelType(e.target.value)}
              className="field-input"
            >
              <option value="">All types</option>
              <option value="train">Train</option>
              <option value="flight">Flight</option>
              <option value="bus">Bus</option>
            </select>
          </div>

          <div>
            <label htmlFor="admin-bookings-sort" className="field-label">
              Order
            </label>
            <select
              id="admin-bookings-sort"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="field-input"
            >
              <option value="tatkal_first">Tatkal first by journey date</option>
              <option value="created_desc">Newest first</option>
              <option value="journey_asc">Journey date (earliest)</option>
            </select>
          </div>
        </form>
      </search>

      {loading ? <LoadingState label="Loading bookings..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadBookings} />
      ) : null}
      {!loading && !error && bookings.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No booking requests found"
          description="Submitted customer booking requests will appear here."
        />
      ) : null}

      {!loading && !error && bookings.length > 0 ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {bookings.map((item) => (
              <div key={item.id} className="card-surface space-y-2 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {item.reference}
                  </span>
                  {item.status ? <StatusBadge label={item.status} /> : null}
                </div>
                <p className="text-slate-700">
                  {item.source} to {item.destination}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDate(item.journeyDate)}
                </p>
                <Link
                  to={`/admin/bookings/${item.id}`}
                  className="btn-secondary w-full"
                >
                  Open booking
                </Link>
              </div>
            ))}
          </div>

          <div className="card-surface hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Reference</th>
                  <th scope="col" className="px-4 py-3">Type</th>
                  <th scope="col" className="px-4 py-3">Route</th>
                  <th scope="col" className="px-4 py-3">Journey date</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bookings.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {item.reference}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700">
                      {item.travelType}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {item.source} to {item.destination}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatDate(item.journeyDate)}
                    </td>
                    <td className="px-4 py-3">
                      {item.status ? <StatusBadge label={item.status} /> : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/bookings/${item.id}`}
                        className="font-medium text-brand-800 hover:underline"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
