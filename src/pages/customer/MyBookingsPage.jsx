import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, PlusCircle, Search } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listMyBookings } from '../../services/bookingService';

export default function MyBookingsPage() {
  useDocumentTitle('My bookings');

  const [searchQuery, setSearchQuery] = useState('');
  const [travelType, setTravelType] = useState('');
  const [sortBy, setSortBy] = useState('created_desc');
  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchBookings() {
    setLoading(true);
    setError('');
    const result = await listMyBookings({
      search: searchQuery,
      travelType,
      sortBy,
      page,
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
    fetchBookings();
  }, [travelType, sortBy, page]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    fetchBookings();
  }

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
          className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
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
              <option value="train">Train</option>
              <option value="flight">Flight</option>
              <option value="bus">Bus</option>
              <option value="hotel">Hotel</option>
              <option value="other">Other</option>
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
    </div>
  );
}
