import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Photo from '../look/Photo';
import RideStatusBadge from './RideStatusBadge';
import { Avatar } from './ui';
import { formatClock, formatDay, isTwoWheeler } from '../../utils/rideFormat';

// What the person can do next, so the list already answers "do I need to open this?"
const ACTION = {
  passenger: { REQUESTED: 'See request', CONFIRMED: 'Open trip', DRIVER_ARRIVED: 'Show start code', IN_PROGRESS: 'Track ride' },
  driver: { REQUESTED: 'Accept or decline', CONFIRMED: 'Open trip', DRIVER_ARRIVED: 'Enter start code', IN_PROGRESS: 'Complete ride' },
};

// A booked seat as a ticket: the time in large figures, the way, the vehicle and the other person.
export default function RideTicket({ booking: b }) {
  const action = b.status === 'COMPLETED' && !b.reviewed ? 'Rate this ride' : ACTION[b.role]?.[b.status] ?? 'Details';
  const [time, half] = formatClock(b.departure_at).split(/\s+/);
  const now = ['IN_PROGRESS', 'DRIVER_ARRIVED'].includes(b.status);
  return (
    <Link to={`/customer/ridemate/bookings/${b.id}`} className={`v-pass press ${now ? 'is-now on-dark' : ''} ${/CANCELLED|DECLINED|REJECTED|EXPIRED|NO_SHOW/.test(b.status) ? 'is-over' : ''}`}>
      <span className="v-pass-main">
        <span className="flex items-center justify-between gap-3"><span className="v-over">{formatDay(b.departure_at)}</span><RideStatusBadge status={b.status} /></span>
        <span className="v-pass-time">{time} <small>{half}</small></span>
        <span className="v-legs"><span className="line-clamp-2">{b.pickup_name}</span><span className="sr-only"> to </span><span className="line-clamp-2">{b.drop_name}</span></span>
        <span aria-hidden="true" className="v-pass-art"><Photo type={isTwoWheeler(b.vehicle_type) ? 'bike' : 'car'} /></span>
      </span>
      <span className="v-pass-foot">
        <Avatar name={b.other?.name} className="h-10 w-10 text-xs" />
        <span className="min-w-0 flex-1 leading-tight"><span className="block truncate font-bold text-ink">{b.other?.name}</span><span className="block truncate text-[13px] text-slate-600">{b.role === 'driver' ? 'Passenger' : 'Driver'}, {b.seats} seat{b.seats > 1 ? 's' : ''}</span></span>
        {b.unread ? <span className="shrink-0 rounded-full bg-action-700 px-2 py-0.5 text-xs font-bold text-white">{b.unread} new</span> : null}
        <span className="v-more">{action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
      </span>
    </Link>
  );
}
