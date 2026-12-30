import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Plane,
  PlusCircle,
  Ticket,
  TrainFront,
  Zap,
} from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import StatusBadge from '../../components/common/StatusBadge';
import CustomerAnnouncement from '../../components/announcements/CustomerAnnouncement';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCustomerDashboardData } from '../../services/bookingService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

function getGreeting(hour = new Date().getHours()) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getTodayIST() {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function getUpcomingConfirmedJourneys(bookings = [], todayIst = getTodayIST()) {
  return bookings
    .filter(
      (b) =>
        b.status === 'confirmed' &&
        Boolean(b.journeyDate) &&
        b.journeyDate >= todayIst
    )
    .sort((a, b) => a.journeyDate.localeCompare(b.journeyDate));
}

const SHORTCUTS = [
  {
    title: 'Train Booking',
    description: 'Normal & reserved rail tickets',
    icon: TrainFront,
    prefill: { travelType: 'Train', bookingType: 'normal' },
    accent: 'bg-blue-50 text-brand-800',
  },
  {
    title: 'Tatkal Booking',
    description: 'Priority next-day train requests',
    icon: Zap,
    prefill: { travelType: 'Train', bookingType: 'tatkal' },
    accent: 'bg-orange-50 text-action-600',
  },
  {
    title: 'Flight Booking',
    description: 'Domestic & international airfares',
    icon: Plane,
    prefill: { travelType: 'Flight', bookingType: 'normal' },
    accent: 'bg-sky-50 text-sky-700',
  },
  {
    title: 'Bus Booking',
    description: 'Intercity sleeper & AC coaches',
    icon: Bus,
    prefill: { travelType: 'Bus', bookingType: 'normal' },
    accent: 'bg-emerald-50 text-emerald-700',
  },
];

function getActionMeta(status) {
  switch (status) {
    case 'payment_rejected':
      return { label: 'Payment Rejected', cta: 'Retry Payment', tone: 'text-red-700 bg-red-50 border-red-200', priority: 1 };
    case 'payment_pending':
      return { label: 'Payment Pending', cta: 'Pay Now', tone: 'text-amber-800 bg-amber-50 border-amber-200', priority: 2 };
    case 'quotation_sent':
      return { label: 'Quotation Available', cta: 'View Quotation', tone: 'text-orange-700 bg-orange-50 border-orange-200', priority: 3 };
    default:
      return null;
  }
}

function getUpdateMeta(status) {
  switch (status) {
    case 'refund_processing':
      return { label: 'Refund Processing', cta: 'View Refund Status' };
    case 'payment_submitted':
    case 'payment_under_verification':
      return { label: 'Payment Verification in Progress', cta: 'View Details' };
    case 'confirmed':
    case 'ticket_available':
      return { label: 'Ticket Confirmed', cta: 'View Details' };
    case 'refunded':
      return { label: 'Refund Completed', cta: 'View Details' };
    default:
      return null;
  }
}

function TravelIcon({ type }) {
  if (type === 'Flight') return <Plane className="h-4 w-4 text-sky-700" aria-hidden="true" />;
  if (type === 'Bus') return <Bus className="h-4 w-4 text-emerald-700" aria-hidden="true" />;
  return <TrainFront className="h-4 w-4 text-brand-800" aria-hidden="true" />;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card-surface h-28 animate-pulse p-5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-14 rounded bg-slate-200" />
          </div>
        ))}
      </div>
      <div className="card-surface h-40 animate-pulse p-6" />
    </div>
  );
}

export default function CustomerDashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const customerName = user?.user_metadata?.full_name?.trim() || '';
  const greeting = getGreeting();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    const result = await getCustomerDashboardData();
    if (result.error) {
      setError(result.error);
      setDashboard(null);
    } else {
      setDashboard(result.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  const derived = useMemo(() => {
    const recent = dashboard?.recentBookings || [];
    const upcoming = getUpcomingConfirmedJourneys(recent);
    const actionItems = recent
      .map((b) => ({ ...b, actionMeta: getActionMeta(b.status) }))
      .filter((b) => Boolean(b.actionMeta))
      .sort((a, b) => a.actionMeta.priority - b.actionMeta.priority);
    const recentUpdates = recent
      .map((b) => ({ ...b, updateMeta: getUpdateMeta(b.status) }))
      .filter((b) => Boolean(b.updateMeta))
      .slice(0, 4);
    return { upcoming, actionItems, recentUpdates };
  }, [dashboard]);

  return (
    <div className="space-y-6">
      {/* 1. Personalized Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0B1739] p-5 text-white shadow-sm sm:p-7">
        <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-orange-300">
              {greeting}{customerName ? `, ${customerName}` : ''}
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-3xl">
              Ready for your next journey?
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Track your requests, review quotations, and download confirmed tickets.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:shrink-0 sm:gap-3">
            <Link
              to="/customer/bookings/new"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#FF6B2C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#e85d22]"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Book a Trip</span>
            </Link>
            <Link
              to="/customer/bookings"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <span>View My Bookings</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Active Announcements */}
      <CustomerAnnouncement />

      {/* 3. Quick Booking Shortcuts */}
      <section aria-label="Quick booking shortcuts">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {SHORTCUTS.map(({ title, description, icon: Icon, prefill, accent }) => (
            <Link
              key={title}
              to="/customer/bookings/new"
              state={{ prefill }}
              className="card-surface group flex h-full flex-col justify-between p-4 transition hover:border-brand-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700"
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`inline-flex h-10 w-10 items-center justify-center rounded-lg ${accent}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700" aria-hidden="true" />
              </div>
              <div className="mt-3">
                <p className="text-sm font-semibold text-slate-900 group-hover:text-brand-800">
                  {title}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{description}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {loading ? <DashboardSkeleton /> : null}
      {!loading && error ? <ErrorState message={error} onRetry={loadDashboard} /> : null}

      {!loading && !error && dashboard ? (
        <>
          {/* 4. Booking Summary Cards */}
          <section aria-label="Booking summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <Link to="/customer/bookings" className="card-surface p-4 transition hover:shadow-md sm:p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Total Bookings</span>
                <span className="rounded-md bg-blue-50 p-1.5 text-brand-700">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{dashboard.totalBookings}</p>
            </Link>

            <Link to="/customer/bookings" className="card-surface p-4 transition hover:shadow-md sm:p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Upcoming Journeys</span>
                <span className="rounded-md bg-sky-50 p-1.5 text-sky-600">
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{derived.upcoming.length}</p>
            </Link>

            <Link to="/customer/bookings" className="card-surface p-4 transition hover:shadow-md sm:p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Pending Actions</span>
                <span className="rounded-md bg-orange-50 p-1.5 text-orange-600">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{derived.actionItems.length}</p>
            </Link>

            <Link to="/customer/tickets" className="card-surface p-4 transition hover:shadow-md sm:p-5">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wide">Confirmed Tickets</span>
                <span className="rounded-md bg-emerald-50 p-1.5 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{dashboard.confirmedBookings}</p>
            </Link>
          </section>

          {/* 5. Action Required */}
          {derived.actionItems.length > 0 ? (
            <section aria-label="Action required" className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">Action Required</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {derived.actionItems.map((item) => (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${item.actionMeta.tone}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.actionMeta.label}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {item.reference} · {item.source} → {item.destination}
                      </p>
                    </div>
                    <Link
                      to={`/customer/bookings/${item.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-sm hover:bg-slate-50"
                    >
                      <span>{item.actionMeta.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* 6. Upcoming Journeys (Confirmed only) */}
          {derived.upcoming.length > 0 ? (
            <section aria-label="Upcoming journeys" className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">Upcoming Journeys</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {derived.upcoming.slice(0, 4).map((b) => {
                  const statusMeta = getBookingStatusMeta(b.status);
                  return (
                    <div key={b.id} className="card-surface flex flex-col justify-between p-5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700">
                            <TravelIcon type={b.travelType} />
                            <span>{b.travelType} · {b.reference}</span>
                          </span>
                          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-base font-bold text-slate-900">
                          <span className="truncate">{b.source}</span>
                          <span className="flex-1 border-b border-dashed border-slate-300" aria-hidden="true" />
                          <span className="truncate">{b.destination}</span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">
                          Journey Date: {formatDate(b.journeyDate)}
                        </p>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Link
                          to={`/customer/bookings/${b.id}`}
                          className="btn-secondary min-h-[44px] px-3.5 py-2 text-xs"
                        >
                          View Details
                        </Link>
                        <Link
                          to="/customer/tickets"
                          className="btn-primary min-h-[44px] px-3.5 py-2 text-xs"
                        >
                          <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download Ticket</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 7. Recent Updates (Informational statuses) */}
          {derived.recentUpdates.length > 0 ? (
            <section aria-label="Recent updates" className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">Recent Updates</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {derived.recentUpdates.map((item) => (
                  <div
                    key={item.id}
                    className="card-surface flex items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Info className="h-3.5 w-3.5 shrink-0 text-brand-700" aria-hidden="true" />
                        <span>{item.updateMeta.label}</span>
                      </div>
                      <p className="mt-0.5 truncate text-sm font-medium text-slate-900">
                        {item.reference} · {item.source} → {item.destination}
                      </p>
                    </div>
                    <Link
                      to={`/customer/bookings/${item.id}`}
                      className="shrink-0 text-xs font-semibold text-brand-800 hover:underline"
                    >
                      {item.updateMeta.cta}
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* 8. Recent Bookings */}
          {dashboard.recentBookings.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No bookings yet"
              description="Submit your first train, flight, or bus booking request to get started."
              action={
                <Link to="/customer/bookings/new" className="btn-primary">
                  Create booking request
                </Link>
              }
            />
          ) : (
            <section className="card-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">Recent bookings</h2>
                <Link to="/customer/bookings" className="text-sm font-medium text-brand-800 hover:underline">
                  View all bookings
                </Link>
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Reference</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Route</th>
                      <th className="px-5 py-3">Journey Date</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {dashboard.recentBookings.map((booking) => {
                      const statusMeta = getBookingStatusMeta(booking.status);
                      return (
                        <tr key={booking.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3.5 font-semibold text-slate-900">{booking.reference}</td>
                          <td className="px-5 py-3.5 text-slate-600">{booking.travelType}</td>
                          <td className="px-5 py-3.5 text-slate-700">
                            {booking.source} → {booking.destination}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">{formatDate(booking.journeyDate)}</td>
                          <td className="px-5 py-3.5">
                            <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Link
                              to={`/customer/bookings/${booking.id}`}
                              className="font-medium text-brand-800 hover:underline"
                            >
                              View Details
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="divide-y divide-slate-200 md:hidden">
                {dashboard.recentBookings.map((booking) => {
                  const statusMeta = getBookingStatusMeta(booking.status);
                  return (
                    <div key={booking.id} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-all text-sm font-semibold text-slate-900">
                            {booking.reference}
                          </p>
                          <p className="text-xs text-slate-500">{booking.travelType}</p>
                        </div>
                        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                      </div>
                      <p className="text-sm text-slate-700">
                        {booking.source} → {booking.destination}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-slate-500">{formatDate(booking.journeyDate)}</span>
                        <Link
                          to={`/customer/bookings/${booking.id}`}
                          className="text-xs font-semibold text-brand-800 hover:underline"
                        >
                          View Details
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
