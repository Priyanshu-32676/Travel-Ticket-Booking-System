import PaymentMonitoring from '../../components/payment/PaymentMonitoring';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ControlCentre from '../../components/admin/ControlCentre';
import AdminAnnouncementForm from '../../components/announcements/AdminAnnouncementForm';
import RailRadarUsageCard from '../../components/train/RailRadarUsageCard';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listAdminFeedback } from '../../services/adminService';
import { getFeedbackRatingMeta } from '../../utils/feedback';
import { formatDateTime } from '../../utils/formatters';

export default function AdminDashboardPage() {
  useDocumentTitle('Admin dashboard');
  const { user } = useAuth();
  const adminName = user?.user_metadata?.full_name || '';
  const [recentFeedback, setRecentFeedback] = useState([]);
  useEffect(() => { listAdminFeedback({ limit: 3 }).then(({ data }) => setRecentFeedback(data || [])); }, []);

  return (
    <div className="animate-page-fade space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-ink">Dashboard</h1>
        <p className="mt-1 text-slate-600">{adminName ? `Welcome, ${adminName}. ` : ''}What waits for you, and how all services are doing.</p>
      </div>
      <ControlCentre />
          <PaymentMonitoring />
          <section aria-labelledby="latest-feedback-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="latest-feedback-heading"
                className="text-xl font-semibold text-ink"
              >
                Latest feedback
              </h2>
              <Link
                to="/admin/feedback"
                className="text-sm font-medium text-brand-800 hover:underline"
              >
                View all
              </Link>
            </div>
            {recentFeedback.length === 0 ? (
              <div className="card-surface p-5 text-sm text-slate-600">
                No customer ratings submitted yet.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                {recentFeedback.map((item) => {
                  const meta = getFeedbackRatingMeta(item.rating);
                  return (
                    <div
                      key={item.bookingId}
                      className="card-surface space-y-2 p-5 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <span aria-hidden="true">{meta?.emoji}</span>
                          <span>{item.rating} / 5</span>
                        </span>
                        <Link
                          to={`/admin/bookings/${item.bookingId}`}
                          className="text-xs font-medium text-brand-800 hover:underline"
                        >
                          {item.bookingReference || 'Booking'}
                        </Link>
                      </div>
                      <p className="font-medium text-slate-800">
                        {item.customerName || 'Customer'}
                      </p>
                      {item.comment ? (
                        <p className="line-clamp-2 text-slate-600">
                          {item.comment}
                        </p>
                      ) : null}
                      <p className="text-xs text-slate-500">
                        {formatDateTime(item.createdAt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      <details className="card-surface p-4">
        <summary className="cursor-pointer font-semibold text-slate-900">Customer announcements</summary>
        <div className="mt-4"><AdminAnnouncementForm /></div>
      </details>
      <RailRadarUsageCard />
    </div>
  );
}
