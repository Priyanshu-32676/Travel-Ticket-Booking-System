import RecentPayments from '../../components/payment/RecentPayments';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarDays, FileText, PlusCircle, Ticket, Users } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import CustomerAnnouncement from '../../components/announcements/CustomerAnnouncement';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCustomerDashboardData } from '../../services/bookingService';
import { listMyTickets } from '../../services/ticketService';
import { formatDate, getBookingStatusMeta } from '../../utils/formatters';

function BookingGroup({ title, items, empty }) {
  return <section className="card-surface motion-enter p-4 sm:p-5">
    <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
    {items.length ? <ul className="mt-3 divide-y divide-slate-200">{items.map(b => {
      const meta = getBookingStatusMeta(b.status);
      const action = b.status === 'payment_rejected' ? 'Retry payment' : b.status === 'payment_pending' ? 'View payment'
        : b.status === 'quotation_sent' ? 'View quotation' : 'View booking';
      return <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0"><p className="font-semibold text-slate-900">{b.source} → {b.destination}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600"><span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" /> {formatDate(b.journeyDate)}</span><span>{b.travelType}</span><span className="inline-flex items-center gap-1"><Users className="h-4 w-4" /> {b.passengerCount} passenger(s)</span></p>
          <p className="text-xs text-slate-500">{b.reference}</p></div>
        <div className="flex flex-wrap items-center gap-2"><StatusBadge label={meta.label} variant={meta.variant} />
          <Link className="btn-secondary" to={'/customer/bookings/' + b.id}>{action}</Link>
        </div>
      </li>;
    })}</ul> : <p className="mt-2 text-sm text-slate-600">{empty}</p>}
  </section>;
}

export default function CustomerDashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError('');
    const [result, ticketResult] = await Promise.all([getCustomerDashboardData(), listMyTickets()]);
    if (result.error) setError(result.error);
    else setDashboard(result.data);
    setTickets((ticketResult.data || []).slice(0, 3));
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  return <div className="animate-page-fade space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm font-medium text-brand-700">Welcome{user?.user_metadata?.full_name ? ', ' + user.user_metadata.full_name : ''}</p>
        <h1 className="text-2xl font-bold text-slate-900">Your travel dashboard</h1>
        <p className="text-sm text-slate-600">Manage your journeys and see what needs your attention.</p></div>
      <Link className="btn-primary" to="/customer/bookings/new"><PlusCircle className="h-4 w-4" /> Book a Ticket</Link>
    </header>
    <CustomerAnnouncement />
    {loading && <div role="status" className="card-surface space-y-3 p-5"><div className="skeleton h-5 w-1/3 rounded" /><div className="skeleton h-12 rounded" /></div>}
    {!loading && error && <ErrorState message={error} onRetry={load} />}
    {!loading && !error && dashboard && <>
      <BookingGroup title="Upcoming journeys" items={dashboard.upcoming || []} empty="No upcoming confirmed journeys." />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <BookingGroup title="Active booking requests" items={dashboard.activeRequests || []} empty="No active requests." />
        <BookingGroup title="Payments to review" items={dashboard.paymentRequests || []} empty="No payments need your attention." />
      </div>
      <RecentPayments />
      <section className="card-surface motion-enter p-5"><div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Ticket className="h-5 w-5" /> Recent tickets</h2>
        <Link to="/customer/tickets" className="text-sm font-medium text-brand-800 hover:underline">My tickets</Link></div>
        {tickets.length ? <ul className="mt-3 divide-y divide-slate-200">{tickets.map(t => <li key={t.id} className="py-2 text-sm">
          <Link className="font-medium text-brand-800 hover:underline" to={'/customer/bookings/' + t.bookingId}>{t.source} → {t.destination}</Link>
          <p className="text-slate-600">{t.bookingReference} · {formatDate(t.journeyDate)}</p></li>)}</ul>
          : <p className="mt-2 text-sm text-slate-600">Issued tickets will appear here.</p>}
      </section>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link className="btn-secondary" to="/customer/notifications"><Bell className="h-4 w-4" /> Notifications ({dashboard.unreadNotifications} unread)</Link>
        <Link className="btn-secondary" to="/customer/history"><FileText className="h-4 w-4" /> View history</Link>
      </div>
    </>}
  </div>;
}
