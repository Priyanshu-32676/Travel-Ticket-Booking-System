import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import RideStatusBadge from './RideStatusBadge';
import { Avatar, RouteLine } from './ui';
import { formatClock, formatDay } from '../../utils/rideFormat';

// What the person can do next, so the list already answers "do I need to open this?"
const ACTION = {
  passenger: { REQUESTED: 'See request', CONFIRMED: 'Open trip', DRIVER_ARRIVED: 'Show start code', IN_PROGRESS: 'Track ride' },
  driver: { REQUESTED: 'Accept or decline', CONFIRMED: 'Open trip', DRIVER_ARRIVED: 'Enter start code', IN_PROGRESS: 'Complete ride' },
};

export default function RideBookingCard({ booking: b }) {
  const action = b.status === 'COMPLETED' && !b.reviewed ? 'Rate this ride' : ACTION[b.role]?.[b.status] ?? 'Details';
  return (
    <Link to={`/customer/ridemate/bookings/${b.id}`} className="rm-card rm-card-link p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-600">{formatDay(b.departure_at)}, {formatClock(b.departure_at)}</p><RideStatusBadge status={b.status} /></div>
      <RouteLine from={b.pickup_name} to={b.drop_name} />
      <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3 text-sm">
        <Avatar name={b.other?.name} className="h-8 w-8 text-xs" />
        <p className="min-w-0 flex-1 truncate text-slate-700">{b.role === 'driver' ? 'Passenger' : 'Driver'}: <strong className="font-semibold text-ink">{b.other?.name}</strong> &middot; {b.seats} seat{b.seats > 1 ? 's' : ''}</p>
        {b.unread ? <span className="shrink-0 rounded-full bg-action-700 px-2 py-0.5 text-xs font-bold text-white">{b.unread} new</span> : null}
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-ink">{action}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
      </div>
    </Link>
  );
}
