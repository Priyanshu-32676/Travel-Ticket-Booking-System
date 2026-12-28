import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminFeedback } from '../../services/adminService';
import {
  FEEDBACK_RATINGS,
  getFeedbackRatingMeta,
} from '../../utils/feedback';
import { formatDateTime } from '../../utils/formatters';

export default function AdminFeedbackPage() {
  useDocumentTitle('Feedback');

  const [items, setItems] = useState([]);
  const [ratingFilter, setRatingFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadFeedback(selectedRating = ratingFilter) {
    setLoading(true);
    setError('');
    const result = await listAdminFeedback({ rating: selectedRating });
    if (result.error) {
      setError(result.error);
      setItems([]);
    } else {
      setItems(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadFeedback(ratingFilter);
  }, [ratingFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Feedback</h1>
          <p className="mt-1 text-sm text-slate-600">
            Customer ratings and comments for confirmed bookings.
          </p>
        </div>

        <div className="w-full sm:w-56">
          <label htmlFor="feedback-rating-filter" className="field-label">
            Filter by rating
          </label>
          <select
            id="feedback-rating-filter"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="field-input"
          >
            <option value="">All ratings</option>
            {[...FEEDBACK_RATINGS].reverse().map((r) => (
              <option key={r.value} value={String(r.value)}>
                {r.value} — {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? <LoadingState label="Loading feedback..." /> : null}
      {!loading && error ? (
        <ErrorState
          message={error}
          onRetry={() => loadFeedback(ratingFilter)}
        />
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No feedback yet"
          description="Submitted customer ratings will appear here."
        />
      ) : null}

      {!loading && !error && items.length > 0 ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {items.map((item) => {
              const meta = getFeedbackRatingMeta(item.rating);
              return (
                <div
                  key={item.bookingId}
                  className="card-surface space-y-2 p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      <span aria-hidden="true">{meta?.emoji}</span>
                      <span>
                        {item.rating} / 5
                        {meta ? ` · ${meta.label}` : ''}
                      </span>
                    </span>
                    <Link
                      to={`/admin/bookings/${item.bookingId}`}
                      className="font-medium text-brand-800 hover:underline"
                    >
                      {item.bookingReference || 'View booking'}
                    </Link>
                  </div>
                  <p className="text-slate-700">
                    {item.customerName || 'Customer'}
                  </p>
                  {item.comment ? (
                    <p className="text-slate-700">{item.comment}</p>
                  ) : null}
                  <p className="text-xs text-slate-500">
                    {formatDateTime(item.createdAt)}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="card-surface hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Rating
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Comment
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Booking
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item) => {
                  const meta = getFeedbackRatingMeta(item.rating);
                  return (
                    <tr key={item.bookingId}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true">{meta?.emoji}</span>
                          <span>{item.rating} / 5</span>
                        </span>
                      </td>
                      <td className="max-w-md px-4 py-3 text-slate-700">
                        {item.comment || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.customerName || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/bookings/${item.bookingId}`}
                          className="font-medium text-brand-800 hover:underline"
                        >
                          {item.bookingReference || item.bookingId}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatDateTime(item.createdAt)}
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
