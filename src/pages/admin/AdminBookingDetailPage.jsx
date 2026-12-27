import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminBookingDetail,
  updateAdminBooking,
} from '../../services/adminService';
import { formatDate } from '../../utils/formatters';

export default function AdminBookingDetailPage() {
  const { id } = useParams();
  useDocumentTitle('Manage booking');

  const [booking, setBooking] = useState(null);
  const [assignedAdminId, setAssignedAdminId] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadDetail() {
    setLoading(true);
    setError('');
    const result = await getAdminBookingDetail(id);
    if (result.error) {
      setError(result.error);
      setBooking(null);
    } else {
      setBooking(result.data);
      setAssignedAdminId(result.data?.assignedAdminId || '');
      setStatus(result.data?.status || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDetail();
  }, [id]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    const { error: saveError } = await updateAdminBooking({
      bookingId: id,
      assignedAdminId,
      status,
    });
    setSaving(false);

    if (saveError) {
      toast.error(saveError);
      return;
    }

    toast.success('Booking updated.');
    loadDetail();
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Bookings</span>
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Manage booking</h1>
      </div>

      {loading ? <LoadingState label="Loading booking details..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadDetail} />
      ) : null}

      {!loading && !error && booking ? (
        <div className="space-y-6">
          <section className="card-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-bold text-slate-900">
                {booking.reference}
              </p>
              {booking.status ? <StatusBadge label={booking.status} /> : null}
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">Travel type</dt>
                <dd className="mt-0.5 capitalize text-slate-900">
                  {booking.travelType}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Route</dt>
                <dd className="mt-0.5 text-slate-900">
                  {booking.source} to {booking.destination}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Journey date</dt>
                <dd className="mt-0.5 text-slate-900">
                  {formatDate(booking.journeyDate)}
                </dd>
              </div>
            </dl>
          </section>

          {booking.passengers?.length ? (
            <section className="card-surface p-6">
              <h2 className="text-lg font-semibold text-slate-900">Passengers</h2>
              <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
                {booking.passengers.map((p, idx) => (
                  <li
                    key={p.id || idx}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span className="font-medium text-slate-900">{p.fullName}</span>
                    <span className="text-slate-600">
                      {p.age} yrs · {p.gender} · {p.passengerType}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <form onSubmit={handleSave} className="card-surface space-y-4 p-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Assignment and status
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="assign-admin" className="field-label">
                  Assigned admin ID
                </label>
                <input
                  id="assign-admin"
                  type="text"
                  value={assignedAdminId}
                  onChange={(e) => setAssignedAdminId(e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="booking-status" className="field-label">
                  Status
                </label>
                <input
                  id="booking-status"
                  type="text"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save booking update'}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
