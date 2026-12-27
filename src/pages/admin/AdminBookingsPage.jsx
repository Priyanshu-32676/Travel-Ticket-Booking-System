import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Search } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminBookings } from '../../services/adminService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

const STATUS_OPTIONS = [
  'request_submitted',
  'under_review',
  'quotation_sent',
  'quotation_rejected',
  'payment_pending',
  'receipt_submitted',
  'payment_verification',
  'payment_rejected',
  'payment_verified',
  'booking_in_progress',
  'confirmed',
  'cancelled',
];

export default function AdminBookingsPage() {
  useDocumentTitle('Bookings');

  const [search, setSearch] = useState('');
  const [travelType, setTravelType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('journey_asc');
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadBookings() {
    setLoading(true);
    setError('');
    const result = await listAdminBookings({
      search,
      travelType,
      status: statusFilter,
      sort,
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
  }, [travelType, statusFilter, sort]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    loadBookings();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review and process customer booking requests.
        </p>
      </div>

      <search>
        <form
          onSubmit={handleSearchSubmit}
          className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="sm:col-span-2">
            <label htmlFor="admin-bookings-search" className="field-label">
              Search reference or route
            </label>
            <div className="flex gap-2">
              <input
                id="admin-bookings-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Reference, source, or destination"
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
              <option value="Flight">Flight</option>
              <option value="Train">Train</option>
              <option value="Bus">Bus</option>
            </select>
          </div>

          <div>
            <label htmlFor="admin-bookings-status" className="field-label">
              Status
            </label>
            <select
              id="admin-bookings-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="field-input"
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {getBookingStatusMeta(st).label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="admin-bookings-sort" className="field-label">
              Order
            </label>
            <select
              id="admin-bookings-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="field-input"
            >
              <option value="journey_asc">Journey date (earliest)</option>
              <option value="created_desc">Newest first</option>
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
            {bookings.map((item) => {
              const meta = getBookingStatusMeta(item.status);
              return (
                <div key={item.id} className="card-surface space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {item.reference}
                    </span>
                    <StatusBadge label={meta.label} variant={meta.variant} />
                  </div>
                  {item.customerName ? (
                    <p className="text-slate-700">{item.customerName}</p>
                  ) : null}
                  <p className="text-slate-700">
                    {item.travelType} · {item.source} to {item.destination}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(item.journeyDate)}
                  </p>
                  <Link
                    to={`/admin/bookings/${item.id}`}
                    className="btn-secondary w-full"
                  >
                    Manage booking
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="card-surface hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Reference</th>
                  <th scope="col" className="px-4 py-3">Customer</th>
                  <th scope="col" className="px-4 py-3">Type</th>
                  <th scope="col" className="px-4 py-3">Route</th>
                  <th scope="col" className="px-4 py-3">Journey date</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bookings.map((item) => {
                  const meta = getBookingStatusMeta(item.status);
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.reference}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.customerName}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.travelType}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.source} to {item.destination}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDate(item.journeyDate)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={meta.label} variant={meta.variant} />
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
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
