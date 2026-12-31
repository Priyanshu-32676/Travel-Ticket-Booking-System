import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
  'refund_processing',
  'refunded',
];

export default function AdminBookingsPage({ requestsOnly = false }) {
  useDocumentTitle(requestsOnly ? 'Booking Requests' : 'All Bookings');
  const [searchParams] = useSearchParams();
  const initialStatus = requestsOnly
    ? 'request_submitted'
    : searchParams.get('status') || '';

  const [search, setSearch] = useState('');
  const [travelType, setTravelType] = useState(searchParams.get('type') || '');
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [sort, setSort] = useState('journey_asc');
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setStatusFilter(
      requestsOnly ? 'request_submitted' : searchParams.get('status') || ''
    );
    setTravelType(searchParams.get('type') || '');
  }, [requestsOnly, searchParams]);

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
        <h1 className="text-3xl font-bold text-ink">
          {requestsOnly ? 'Booking Requests' : 'All Bookings'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {requestsOnly
            ? 'New customer booking requests waiting for review.'
            : 'Review and process all customer bookings, ordered by nearest journey date.'}
        </p>
      </div>

      <search>
        <form
          onSubmit={handleSearchSubmit}
          className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="sm:col-span-2">
            <label htmlFor="admin-bookings-search" className="field-label">
              Search by reference, name, or phone
            </label>
            <div className="flex gap-2">
              <input
                id="admin-bookings-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Reference, customer name, or phone"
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

          {!requestsOnly ? (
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
          ) : null}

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
              <option value="journey_asc">Nearest journey date</option>
              <option value="created_desc">Newest first</option>
            </select>
          </div>
        </form>
        {!requestsOnly ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === 'refund_processing' ? '' : 'refund_processing'
                )
              }
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === 'refund_processing'
                  ? 'border-action-500 bg-action-50 text-action-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Refunds pending
            </button>
          </div>
        ) : null}
      </search>

      {loading ? <LoadingState label="Loading bookings..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadBookings} />
      ) : null}
      {!loading && !error && bookings.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No booking requests found"
          description="Matching customer booking requests will appear here."
        />
      ) : null}

      {!loading && !error && bookings.length > 0 ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {bookings.map((item) => {
              const meta = getBookingStatusMeta(item.status);
              return (
                <div key={item.id} className="card-surface space-y-2 p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <span className="block font-semibold text-slate-900">
                        {item.reference}
                      </span>
                      {item.travelType === 'Train' ? (
                        <span className="inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">
                          Class: {item.trainClass || 'Not provided'}
                        </span>
                      ) : null}
                    </div>
                    <StatusBadge label={meta.label} variant={meta.variant} />
                  </div>
                  {item.customerName ? (
                    <p className="text-slate-700">
                      {item.customerName}
                      {item.customerPhone ? ` · ${item.customerPhone}` : ''}
                    </p>
                  ) : null}
                  <p className="text-slate-700">
                    {item.travelType}
                    {item.travelType === 'Train' && item.bookingType
                      ? ` (${item.bookingType === 'tatkal' ? 'Tatkal' : 'Normal'})`
                      : ''}{' '}
                    · {item.source} to {item.destination}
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
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {item.reference}
                        </div>
                        {item.travelType === 'Train' ? (
                          <span className="mt-1 inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">
                            Class: {item.trainClass || 'Not provided'}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{item.customerName}</div>
                        {item.customerPhone ? (
                          <div className="text-xs text-slate-500">
                            {item.customerPhone}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.travelType}
                        {item.travelType === 'Train' && item.bookingType
                          ? ` (${item.bookingType === 'tatkal' ? 'Tatkal' : 'Normal'})`
                          : ''}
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
