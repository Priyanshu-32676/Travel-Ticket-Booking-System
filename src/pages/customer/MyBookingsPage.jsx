import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, PlusCircle, Search } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listMyBookings } from '../../services/bookingService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

const PAGE_SIZE = 10;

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

export default function MyBookingsPage() {
  useDocumentTitle('My bookings');

  const [searchQuery, setSearchQuery] = useState('');
  const [travelType, setTravelType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_desc');
  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchBookings() {
    setLoading(true);
    setError('');
    const result = await listMyBookings({
      search: searchQuery,
      travelType,
      status: statusFilter,
      sortBy,
      page,
      pageSize: PAGE_SIZE,
    });
    if (result.error) {
      setError(result.error);
      setBookings([]);
      setTotal(0);
    } else {
      setBookings(result.data || []);
      setTotal(result.total || 0);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchBookings();
  }, [travelType, statusFilter, sortBy, page]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    fetchBookings();
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My bookings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Search, filter, and track your submitted booking requests.
          </p>
        </div>
        <Link to="/customer/bookings/new" className="btn-primary">
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>New booking</span>
        </Link>
      </div>

      {/* Filters */}
      <search>
        <form
          onSubmit={handleSearchSubmit}
          className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="sm:col-span-2">
            <label htmlFor="bookings-search" className="field-label">
              Search by reference or route
            </label>
            <div className="flex gap-2">
              <input
                id="bookings-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Booking reference, source, or destination"
                className="field-input"
              />
              <button type="submit" className="btn-secondary shrink-0">
                <Search className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Search</span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="bookings-travel-type" className="field-label">
              Travel type
            </label>
            <select
              id="bookings-travel-type"
              value={travelType}
              onChange={(e) => {
                setTravelType(e.target.value);
                setPage(1);
              }}
              className="field-input"
            >
              <option value="">All types</option>
              <option value="Flight">Flight</option>
              <option value="Train">Train</option>
              <option value="Bus">Bus</option>
            </select>
          </div>

          <div>
            <label htmlFor="bookings-status" className="field-label">
              Status
            </label>
            <select
              id="bookings-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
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
            <label htmlFor="bookings-sort" className="field-label">
              Sort by
            </label>
            <select
              id="bookings-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="field-input"
            >
              <option value="created_desc">Newest first</option>
              <option value="created_asc">Oldest first</option>
              <option value="journey_asc">Journey date (earliest)</option>
              <option value="journey_desc">Journey date (latest)</option>
            </select>
          </div>
        </form>
      </search>

      {loading ? <LoadingState label="Loading bookings..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={fetchBookings} />
      ) : null}
      {!loading && !error && bookings.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No bookings found"
          description="Your submitted booking requests will appear here."
          action={
            <Link to="/customer/bookings/new" className="btn-primary">
              Send booking request
            </Link>
          }
        />
      ) : null}

      {!loading && !error && bookings.length > 0 ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {bookings.map((item) => {
              const statusMeta = getBookingStatusMeta(item.status);
              return (
                <div key={item.id} className="card-surface space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {item.reference}
                    </span>
                    <StatusBadge
                      label={statusMeta.label}
                      variant={statusMeta.variant}
                    />
                  </div>
                  <p className="text-slate-700">
                    {item.travelType} · {item.source} to {item.destination}
                  </p>
                  <p className="text-xs text-slate-500">
                    Journey: {formatDate(item.journeyDate)} · Passengers:{' '}
                    {item.passengerCount}
                  </p>
                  <Link
                    to={`/customer/bookings/${item.id}`}
                    className="btn-secondary w-full"
                  >
                    View details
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
                  <th scope="col" className="px-4 py-3">Type</th>
                  <th scope="col" className="px-4 py-3">Route</th>
                  <th scope="col" className="px-4 py-3">Journey date</th>
                  <th scope="col" className="px-4 py-3">Passengers</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Created</th>
                  <th scope="col" className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bookings.map((item) => {
                  const statusMeta = getBookingStatusMeta(item.status);
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.reference}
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
                      <td className="px-4 py-3 text-slate-700">
                        {item.passengerCount}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={statusMeta.label}
                          variant={statusMeta.variant}
                        />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/customer/bookings/${item.id}`}
                          className="font-medium text-brand-800 hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
              <span>
                Page {page} of {totalPages} ({total} bookings)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
