import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bus,
  Check,
  Copy,
  FileText,
  Plane,
  PlusCircle,
  Search,
  Ticket,
  TrainFront,
  X,
} from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listMyBookings } from '../../services/bookingService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';
import { getTodayIST } from './CustomerDashboardPage';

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
  'refund_processing',
  'refunded',
];

const CATEGORY_TABS = [
  { id: 'all', label: 'All Bookings' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'action', label: 'Action Required' },
  { id: 'past', label: 'Past Trips' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'refunds', label: 'Refunds' },
];

const ACTION_STATUSES = new Set(['quotation_sent', 'payment_pending', 'payment_rejected']);
const REFUND_STATUSES = new Set(['refund_processing', 'refunded']);

function matchesCategory(booking, tabId, todayIst) {
  switch (tabId) {
    case 'upcoming':
      return booking.status === 'confirmed' && Boolean(booking.journeyDate) && booking.journeyDate >= todayIst;
    case 'action':
      return ACTION_STATUSES.has(booking.status);
    case 'past':
      return booking.status === 'confirmed' && Boolean(booking.journeyDate) && booking.journeyDate < todayIst;
    case 'cancelled':
      return booking.status === 'cancelled';
    case 'refunds':
      return REFUND_STATUSES.has(booking.status);
    default:
      return true;
  }
}

function getContextualAction(status) {
  switch (status) {
    case 'quotation_sent':
      return { label: 'View Quotation', primary: true };
    case 'payment_pending':
      return { label: 'Pay Now', primary: true };
    case 'payment_rejected':
      return { label: 'Retry Payment', primary: true };
    case 'payment_verification':
    case 'receipt_submitted':
      return { label: 'View Payment Status', primary: false };
    case 'refund_processing':
      return { label: 'View Refund Status', primary: false };
    case 'refunded':
      return { label: 'View Refund Details', primary: false };
    default:
      return null;
  }
}

function TravelIcon({ type }) {
  if (type === 'Flight') return <Plane className="h-4 w-4 text-sky-700" aria-hidden="true" />;
  if (type === 'Bus') return <Bus className="h-4 w-4 text-emerald-700" aria-hidden="true" />;
  return <TrainFront className="h-4 w-4 text-brand-800" aria-hidden="true" />;
}

export default function MyBookingsPage() {
  useDocumentTitle('My bookings');

  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [travelType, setTravelType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_desc');
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState('');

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

  function handleClearFilters() {
    setActiveTab('all');
    setSearchQuery('');
    setTravelType('');
    setStatusFilter('');
    setSortBy('created_desc');
    setPage(1);
  }

  async function handleCopyReference(id, reference) {
    try {
      await navigator.clipboard.writeText(reference);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 1500);
    } catch {
      // Clipboard unavailable in some environments
    }
  }

  const todayIst = getTodayIST();
  const tabCounts = useMemo(() => {
    const counts = { all: bookings.length, upcoming: 0, action: 0, past: 0, cancelled: 0, refunds: 0 };
    for (const b of bookings) {
      if (matchesCategory(b, 'upcoming', todayIst)) counts.upcoming += 1;
      if (matchesCategory(b, 'action', todayIst)) counts.action += 1;
      if (matchesCategory(b, 'past', todayIst)) counts.past += 1;
      if (matchesCategory(b, 'cancelled', todayIst)) counts.cancelled += 1;
      if (matchesCategory(b, 'refunds', todayIst)) counts.refunds += 1;
    }
    return counts;
  }, [bookings, todayIst]);

  const filteredBookings = useMemo(
    () => bookings.filter((b) => matchesCategory(b, activeTab, todayIst)),
    [bookings, activeTab, todayIst]
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasActiveFilters = Boolean(searchQuery || travelType || statusFilter || activeTab !== 'all');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your journeys, payments and tickets in one place.
          </p>
        </div>
        <Link
          to="/customer/bookings/new"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#FF6B2C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#e85d22]"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>New Booking</span>
        </Link>
      </div>

      {/* Category Tabs */}
      <div className="overflow-x-auto pb-1">
        <div role="tablist" aria-label="Booking categories" className="inline-flex min-w-full gap-2 border-b border-slate-200 pb-2">
          {CATEGORY_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#0B1739] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tabCounts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filters */}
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
              <button type="submit" className="btn-secondary min-h-[44px] shrink-0">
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
              <option value="Train">Train</option>
              <option value="Flight">Flight</option>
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
              <option value="created_desc">Newest booking first</option>
              <option value="created_asc">Oldest booking first</option>
              <option value="journey_asc">Nearest journey first</option>
              <option value="journey_desc">Latest journey date first</option>
            </select>
          </div>
        </form>
      </search>

      {/* Active Filter Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Showing <strong className="text-slate-900">{filteredBookings.length}</strong> booking
          {filteredBookings.length === 1 ? '' : 's'}
        </span>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex items-center gap-1 font-semibold text-brand-800 hover:underline"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        ) : null}
      </div>

      {loading ? <LoadingState label="Loading bookings..." /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={fetchBookings} /> : null}

      {!loading && !error && filteredBookings.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={hasActiveFilters ? 'No matching bookings' : 'No bookings yet'}
          description={
            hasActiveFilters
              ? 'Try clearing or adjusting your search and category filters.'
              : 'Submit your first train, flight, or bus booking request.'
          }
          action={
            hasActiveFilters ? (
              <button type="button" onClick={handleClearFilters} className="btn-secondary">
                Clear filters
              </button>
            ) : (
              <Link to="/customer/bookings/new" className="btn-primary">
                Create booking request
              </Link>
            )
          }
        />
      ) : null}

      {/* Itinerary-style Booking Cards */}
      {!loading && !error && filteredBookings.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredBookings.map((booking) => {
            const statusMeta = getBookingStatusMeta(booking.status);
            const contextual = getContextualAction(booking.status);
            const isConfirmed = booking.status === 'confirmed' || booking.status === 'ticket_available';
            return (
              <article key={booking.id} className="card-surface flex flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
                        <TravelIcon type={booking.travelType} />
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="break-all text-sm font-bold text-slate-900">
                            {booking.reference}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyReference(booking.id, booking.reference)}
                            aria-label={`Copy reference ${booking.reference}`}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            {copiedId === booking.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                        <p className="text-xs text-slate-500">
                          {booking.travelType}
                          {booking.bookingType ? ` · ${booking.bookingType}` : ''}
                        </p>
                      </div>
                    </div>
                    <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                  </div>

                  <div className="mt-4 flex items-center gap-2 text-base font-bold text-slate-900">
                    <span className="truncate">{booking.source}</span>
                    <span className="flex-1 border-b border-dashed border-slate-300" aria-hidden="true" />
                    <span className="truncate">{booking.destination}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>Journey: {formatDate(booking.journeyDate)}</span>
                    {booking.passengerCount ? <span>Passengers: {booking.passengerCount}</span> : null}
                    {booking.trainClass ? <span>Class: {booking.trainClass}</span> : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <Link
                    to={`/customer/bookings/${booking.id}`}
                    className="btn-secondary min-h-[44px] px-3.5 py-2 text-xs"
                  >
                    View Details
                  </Link>
                  {contextual ? (
                    <Link
                      to={`/customer/bookings/${booking.id}`}
                      className={`min-h-[44px] px-3.5 py-2 text-xs ${
                        contextual.primary ? 'btn-primary' : 'btn-secondary'
                      }`}
                    >
                      {contextual.label}
                    </Link>
                  ) : null}
                  {isConfirmed ? (
                    <Link
                      to="/customer/tickets"
                      className="btn-primary min-h-[44px] px-3.5 py-2 text-xs"
                    >
                      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download Ticket</span>
                    </Link>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm">
          <span className="text-slate-600">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="btn-secondary min-h-[44px] px-3 py-1.5 text-xs disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
