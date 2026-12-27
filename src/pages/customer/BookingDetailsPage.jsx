import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getMyBookingDetails } from '../../services/bookingService';

export default function BookingDetailsPage() {
  const { id } = useParams();
  useDocumentTitle('Booking details');

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchDetails() {
    setLoading(true);
    setError('');
    const result = await getMyBookingDetails(id);
    if (result.error) {
      setError(result.error);
      setBooking(null);
    } else {
      setBooking(result.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchDetails();
  }, [id]);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/customer/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My bookings</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Booking details</h1>
      </div>

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={fetchDetails} />
      ) : null}
      {!loading && !error && booking ? (
        <div className="card-surface p-6">
          <p className="text-sm text-slate-700">Booking loaded.</p>
        </div>
      ) : null}
    </div>
  );
}
