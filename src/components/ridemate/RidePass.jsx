import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Photo from '../look/Photo';
import RideStatusBadge from './RideStatusBadge';
import { Avatar } from './ui';
import { formatClock, formatDay, isTwoWheeler } from '../../utils/rideFormat';

const ACTION = { REQUESTED: 'See request', CONFIRMED: 'Open trip' };
const clock = (iso) => formatClock(iso).split(/\s+/);

// The next journey as a pass: the time in large figures, the way, and who drives.
export default function RidePass({ booking: b }) {
  const [time, half] = clock(b.departure_at);
  return (
    <Link to={`/customer/ridemate/bookings/${b.id}`} className="v-pass press">
      <span className="v-pass-main">
        <span className="flex items-center justify-between gap-3"><span className="v-over">{formatDay(b.departure_at)}</span><RideStatusBadge status={b.status} /></span>
        <span className="v-pass-time">{time}<small>{half}</small></span>
        <span className="v-legs"><span className="line-clamp-2">{b.pickup_name}</span><span className="sr-only"> to </span><span className="line-clamp-2">{b.drop_name}</span></span>
        <span aria-hidden="true" className="v-pass-art"><Photo type={isTwoWheeler(b.vehicle_type) ? 'bike' : 'car'} /></span>
      </span>
      <span className="v-pass-foot">
        <Avatar name={b.other?.name} className="h-9 w-9 text-xs" />
        <span className="min-w-0 flex-1 leading-tight"><span className="block truncate font-bold text-ink">{b.other?.name}</span><span className="block truncate text-[13px] text-slate-600">{b.role === 'driver' ? 'Passenger' : 'Driver'}, {b.seats} seat{b.seats > 1 ? 's' : ''}{b.unread ? `, ${b.unread} new message${b.unread > 1 ? 's' : ''}` : ''}</span></span>
        <span className="v-more">{ACTION[b.status] ?? 'Details'}<ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
      </span>
    </Link>
  );
}
