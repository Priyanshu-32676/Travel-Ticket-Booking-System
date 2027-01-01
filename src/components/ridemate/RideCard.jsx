import { Link } from 'react-router-dom';
import { BadgeCheck, Briefcase, Footprints, HardHat, Snowflake, Star, Users, Zap } from 'lucide-react';
import { Avatar, RouteLine } from './ui';
import { rideFeesPaise, rupees } from '../../services/ridePaymentService';
import { LUGGAGE_LABELS, VEHICLE_LABELS, formatClock, formatDay, formatDuration, formatKm, isTwoWheeler } from '../../utils/rideFormat';

const Fact = ({ icon: Icon, children }) => <li className="inline-flex items-center gap-1.5"><Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />{children}</li>;

// One ride in a list of search results. The whole card opens the ride.
export default function RideCard({ ride: r, state, selected = false, onSelect }) {
  const arrives = r.duration_minutes ? new Date(new Date(r.departure_at).getTime() + r.duration_minutes * 60000) : null;
  const seats = r.remaining_seats ?? 0;
  return (
    <Link to={`/customer/ridemate/rides/${r.ride_id}`} state={state} onMouseEnter={onSelect} onFocus={onSelect} className={`rm-card rm-card-link p-4 ${selected ? '!border-ink' : ''}`}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold text-slate-600">{formatDay(r.departure_at)}{r.duration_minutes ? <span className="block font-normal">{formatDuration(r.duration_minutes * 60)}{r.distance_km ? ` · ${r.distance_km} km` : ''}</span> : null}</p>
        <p className="shrink-0 text-right"><span className="block font-display text-xl font-bold leading-tight text-ink">{r.cost_paise ? rupees(r.cost_paise) : 'Free'}</span><span className="block text-xs text-slate-600">{r.cost ? `${rupees(r.cost.share_paise)} share + ${rupees(rideFeesPaise(r.cost))} fees` : r.cost_paise ? '1 seat, with fees' : 'no payment'}</span></p>
      </div>
      <RouteLine from={r.pickup_name} to={r.destination_name} stops={r.stops} fromTime={formatClock(r.departure_at)} toTime={arrives ? formatClock(arrives) : ''} />
      <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-3">
        <Avatar name={r.driver_name} className="h-10 w-10 text-sm" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-ink">{r.driver_name || 'Member'}{r.driver_verified ? <BadgeCheck className="h-4 w-4 text-emerald-700" aria-label="Verified" /> : null}{r.driver_rating ? <span className="inline-flex items-center gap-1 font-normal text-slate-700"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" /><span className="sr-only">rated </span>{r.driver_rating} ({r.driver_review_count})</span> : <span className="font-normal text-slate-600">New driver</span>}</p>
          <p className="truncate text-slate-600">{r.manufacturer} {r.model} &middot; {VEHICLE_LABELS[r.vehicle_type] ?? 'Vehicle'} &middot; {r.masked_registration}</p>
        </div>
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-slate-700">
        <Fact icon={Users}>{seats} seat{seats === 1 ? '' : 's'} left</Fact>
        {r.pickup_walk_meters != null ? <Fact icon={Footprints}>{r.pickup_walk_meters < 100 ? 'At your pickup' : `${formatKm(r.pickup_walk_meters)} from pickup`}</Fact> : null}
        {r.instant_booking ? <Fact icon={Zap}>Confirmed at once</Fact> : null}
        {r.ac_available ? <Fact icon={Snowflake}>AC</Fact> : null}
        {isTwoWheeler(r.vehicle_type) ? <Fact icon={HardHat}>{r.helmet_available ? 'Helmet provided' : 'Bring a helmet'}</Fact> : null}
        {r.luggage_allowance && r.luggage_allowance !== 'none' ? <Fact icon={Briefcase}>{LUGGAGE_LABELS[r.luggage_allowance]}</Fact> : null}
      </ul>
    </Link>
  );
}
