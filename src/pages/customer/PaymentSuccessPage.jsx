import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PaymentSuccess from '../../components/payment/PaymentSuccess';
import LoadingState from '../../components/common/LoadingState';
import ErrorState from '../../components/common/ErrorState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getMyBookingDetails } from '../../services/bookingService';

export default function PaymentSuccessPage() {
  const { id } = useParams();
  useDocumentTitle('Payment confirmation');
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    getMyBookingDetails(id).then(r => { if (active) setResult(r); });
    return () => { active = false; };
  }, [id, revision]);
  if (!result) return <LoadingState label="Loading payment confirmation..." />;
  if (result.error) return <ErrorState message={result.error} onRetry={() => { setResult(null); setRevision(r => r + 1); }} />;
  if (result.data?.payment?.gatewayProvider !== 'razorpay' || result.data.payment.status !== 'verified') {
    return <section className="card-surface space-y-3 p-6"><h1 className="text-xl font-semibold">Payment confirmation unavailable</h1>
      <p className="text-sm text-slate-600">Check your booking for the latest payment status before paying again.</p>
      <Link className="btn-secondary" to={'/customer/bookings/' + id}>View booking</Link></section>;
  }
  return <PaymentSuccess booking={result.data} />;
}
