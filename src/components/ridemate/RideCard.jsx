import { Link } from 'react-router-dom';
import { Armchair, BadgeCheck, Briefcase, Footprints, HardHat, Snowflake, Star, Zap } from 'lucide-react';
import Photo from '../look/Photo';
import { Avatar } from './ui';
import { rideFeesPaise, rupees } from '../../services/ridePaymentService';
import { LUGGAGE_LABELS, VEHICLE_LABELS, formatClock, formatDay, formatDuration, formatKm, isTwoWheeler } from '../../utils/rideFormat';

const Fact = ({ icon: Icon, strong, children }) => <li className={`v-fact ${strong ? 'is-strong' : ''}`}><Icon className="h-4 w-4" aria-hidden="true" />{children}</li>;
const Clock = ({ iso }) => { const [time, half] = formatClock(iso).split(/\s+/); return <span className="v-clock">{time}<small> {half}</small></span>; };

// One ride in a list of search results: when it starts and ends, the way between, who drives and the price. The whole card opens the ride.
export default function RideCard({ ride: r, state, selected = false, onSelect }) {
  const arrives = r.duration_minutes ? new Date(new Date(r.departure_at).getTime() + r.duration_minutes * 60000) : null;
  const seats = r.remaining_seats ?? 0;
  const two = isTwoWheeler(r.vehicle_type);
  return (
    <Link to={`/customer/ridemate/rides/${r.ride_id}`} state={state} onMouseEnter={onSelect} onFocus={onSelect} className={`v-ride press ${selected ? 'is-on' : ''}`}>
      <span className="v-over">{formatDay(r.departure_at)}{r.distance_km ? <> &middot; {r.distance_km} km</> : null}{r.stops?.length ? <> &middot; via {r.stops.map((s) => (typeof s === 'string' ? s : s.name)).join(', ')}</> : null}</span>
      <span className="v-ride-way">
        <span className="v-end"><Clock iso={r.departure_at} /><span className="sr-only">From </span><span className="v-where">{r.pickup_name}</span></span>
        <span className="v-run"><Photo type={two ? 'bike' : 'car'} /><span aria-hidden="true" className="v-run-line" /><span className="v-run-note">{r.duration_minutes ? formatDuration(r.duration_minutes * 60) : 'direct'}</span></span>
        <span className="v-end is-last">{arrives ? <Clock iso={arrives} /> : null}<span className="sr-only">To </span><span className="v-where">{r.destination_name}</span></span>
      </span>
      <ul className="v-facts">
        <Fact icon={Armchair} strong>{seats} seat{seats === 1 ? '' : 's'} left</Fact>
        {r.pickup_walk_meters != null ? <Fact icon={Footprints}>{r.pickup_walk_meters < 100 ? 'At your pickup' : `${formatKm(r.pickup_walk_meters)} from pickup`}</Fact> : null}
        {r.instant_booking ? <Fact icon={Zap}>Confirmed at once</Fact> : null}
        {r.ac_available ? <Fact icon={Snowflake}>AC</Fact> : null}
        {two ? <Fact icon={HardHat}>{r.helmet_available ? 'Helmet provided' : 'Bring a helmet'}</Fact> : null}
        {r.luggage_allowance && r.luggage_allowance !== 'none' ? <Fact icon={Briefcase}>{LUGGAGE_LABELS[r.luggage_allowance]}</Fact> : null}
      </ul>
      <span className="v-ride-foot">
        <Avatar name={r.driver_name} className="h-11 w-11 text-sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-bold text-ink"><span className="truncate">{r.driver_name || 'Member'}</span>{r.driver_verified ? <BadgeCheck className="h-[18px] w-[18px] shrink-0 text-emerald-700" aria-label="Verified" /> : null}{r.driver_rating ? <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-slate-700"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" /><span className="sr-only">rated </span>{r.driver_rating} ({r.driver_review_count})</span> : <span className="shrink-0 text-sm font-medium text-slate-600">New driver</span>}</span>
          <span className="block text-[13px] leading-snug text-slate-600">{r.manufacturer} {r.model}<span className="sr-only">, {VEHICLE_LABELS[r.vehicle_type] ?? 'Vehicle'}</span> &middot; {r.masked_registration}</span>
        </span>
        <span className="shrink-0 text-right"><span className="v-price">{r.cost_paise ? rupees(r.cost_paise) : 'Free'}</span><span className="block text-xs text-slate-600">{r.cost ? `${rupees(r.cost.share_paise)} + ${rupees(rideFeesPaise(r.cost))} fees` : r.cost_paise ? '1 seat, with fees' : 'no payment'}</span></span>
      </span>
    </Link>
  );
}
