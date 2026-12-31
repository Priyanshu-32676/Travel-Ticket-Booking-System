import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import { getMyRideBookings, getRideUpdates, markRideUpdatesRead } from '../../services/rideBookingService';
import RideMatchingRequests from '../../components/ridemate/RideMatchingRequests';
import { cancelRide, cancelRideSeries, changeRideTime, getMyRides, repeatRide } from '../../services/rideService';
import { REPEAT_OPTIONS, formatRideTime, isLiveBooking, repeatDates } from '../../utils/rideFormat';

const TABS = [['booked', 'My Bookings'], ['requests', 'Ride Requests'], ['offered', 'My Offered Rides'], ['history', 'History'], ['updates', 'Updates']];
const OPEN_RIDE = ['DRAFT', 'PUBLISHED', 'FULL', 'IN_PROGRESS'];

function BookingRow({ b }) {
  return (
    <Link to={`/customer/ridemate/bookings/${b.id}`} className="card-surface block p-4 transition hover:border-slate-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">{b.pickup_name} &rarr; {b.drop_name}</span>
        <RideStatusBadge status={b.status} />
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {formatRideTime(b.departure_at)} &middot; {b.seats} seat{b.seats > 1 ? 's' : ''} &middot; {b.role === 'driver' ? 'Passenger' : 'Driver'}: {b.other?.name}
        {b.unread ? <span className="ml-2 rounded-full bg-action-700 px-2 py-0.5 text-xs font-bold text-white">{b.unread} new</span> : null}
      </p>
    </Link>
  );
}

// The input shows Indian time whatever the phone is set to.
const istInput = (iso) => new Date(new Date(iso).getTime() + 5.5 * 3600000).toISOString().slice(0, 16);

function RideRow({ r, onCancel, onRepeat, onMove, onCancelSeries }) {
  const [time, setTime] = useState(null);
  const open = onCancel && r.status === 'PUBLISHED';
  return (
    <div className="card-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">{r.pickup_name} &rarr; {r.destination_name}</span>
        <RideStatusBadge status={r.status} />
      </div>
      <p className="mt-1 text-sm text-slate-600">{formatRideTime(r.departure_at)} &middot; {r.ride_reference} &middot; up to {r.reserved_seats} of {r.seats_offered} seats taken</p>
      {onCancel && ['DRAFT', 'PUBLISHED', 'FULL'].includes(r.status) ? <button type="button" onClick={() => onCancel(r)} className="mr-4 mt-2 text-sm font-bold text-rose-700 hover:underline">Cancel ride</button> : null}
      {open && r.series_id ? <button type="button" onClick={() => onCancelSeries(r)} className="mr-4 mt-2 text-sm font-bold text-rose-700 hover:underline">Cancel all repeats</button> : null}
      {open && time === null ? <button type="button" onClick={() => setTime(istInput(r.departure_at))} className="mr-4 mt-2 text-sm font-bold text-ink hover:underline">Change time</button> : null}
      {open && time !== null ? (
        <form onSubmit={(e) => { e.preventDefault(); onMove(r, new Date(`${time}:00+05:30`).toISOString()).then((ok) => { if (ok) setTime(null); }); }} className="mt-3 flex flex-wrap items-end gap-2 text-sm">
          <label className="font-semibold">New time (IST)<input type="datetime-local" required value={time} onChange={(e) => setTime(e.target.value)} className="field-input mt-1" /></label>
          <button type="submit" className="btn-primary">Save</button>
          <button type="button" onClick={() => setTime(null)} className="btn-secondary">Back</button>
        </form>
      ) : null}
      {onRepeat && r.status === 'PUBLISHED' ? (
        <select aria-label={`Repeat ride ${r.ride_reference}`} value="" onChange={(e) => onRepeat(r, e.target.value)} className="mt-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-semibold text-ink">
          <option value="" disabled>Repeat this ride…</option>
          {Object.entries(REPEAT_OPTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : null}
      {open ? <RideMatchingRequests ride={r} /> : null}
    </div>
  );
}

export default function RideMateMyRidesPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([t]) => t === params.get('tab')) ? params.get('tab') : 'booked';
  const [state, setState] = useState({ loading: true, error: '', passenger: [], driver: [], rides: [], updates: [] });

  const load = useCallback(async () => {
    const [p, d, r, u] = await Promise.all([getMyRideBookings('passenger'), getMyRideBookings('driver'), getMyRides(), getRideUpdates()]);
    setState({ loading: false, error: p.error || d.error || r.error || '', passenger: p.data, driver: d.data, rides: r.data, updates: u.data });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function cancel(ride) {
    const reason = window.prompt('Why are you cancelling? Passengers will see this.');
    if (!reason) return;
    const { error } = await cancelRide(ride.id, reason);
    if (error) toast.error(error);
    else { toast.success('Ride cancelled'); load(); }
  }

  async function cancelSeries(ride) {
    const reason = window.prompt('This cancels every future ride in this series. Why? Passengers will see this.');
    if (!reason) return;
    const { data, error } = await cancelRideSeries(ride.id, reason);
    if (error) toast.error(error);
    else { toast.success(`${data.cancelled} rides cancelled`); load(); }
  }

  async function move(ride, at) {
    const { error } = await changeRideTime(ride.id, at);
    if (error) toast.error(error);
    else { toast.success('Time changed'); load(); }
    return !error;
  }

  async function repeat(ride, pattern) {
    const dates = repeatDates(ride.departure_at, pattern);
    if (!window.confirm(`Publish this ride again on ${dates.length} dates, ${formatRideTime(dates[0])} to ${formatRideTime(dates.at(-1))}?`)) return;
    const { data, error } = await repeatRide(ride.id, dates);
    if (error) toast.error(error);
    else { toast.success(`${data.created} rides published`); load(); }
  }

  async function readAll() {
    await markRideUpdatesRead(state.updates.filter((u) => !u.is_read).map((u) => u.id));
    load();
  }

  const live = (list) => list.filter((b) => isLiveBooking(b.status));
  const past = (list) => list.filter((b) => !isLiveBooking(b.status));
  const requests = live(state.driver);
  const waiting = requests.filter((b) => b.status === 'REQUESTED').length;
  const unread = state.updates.filter((u) => !u.is_read).length;
  const counts = { requests: waiting, updates: unread };

  const items = {
    booked: live(state.passenger).map((b) => <BookingRow key={b.id} b={b} />),
    requests: requests.map((b) => <BookingRow key={b.id} b={b} />),
    offered: state.rides.filter((r) => OPEN_RIDE.includes(r.status)).map((r) => <RideRow key={r.id} r={r} onCancel={cancel} onRepeat={repeat} onMove={move} onCancelSeries={cancelSeries} />),
    history: [
      ...past([...state.passenger, ...state.driver]).map((b) => <BookingRow key={b.id} b={b} />),
      ...state.rides.filter((r) => !OPEN_RIDE.includes(r.status)).map((r) => <RideRow key={r.id} r={r} />),
    ],
    updates: state.updates.map((u) => (
      <div key={u.id} className={`card-surface p-4 ${u.is_read ? '' : 'border-l-4 border-l-action-700'}`}>
        <p className="font-bold text-ink">{u.title}</p>
        <p className="text-sm text-slate-700">{u.body}</p>
        <p className="mt-1 text-xs text-slate-600">{formatRideTime(u.created_at)}</p>
      </div>
    )),
  }[tab];
  const empty = {
    booked: ['You have no upcoming bookings.', '/customer/ridemate/find', 'Find a ride'],
    requests: ['No one has asked for a seat yet.', '/customer/ridemate/offer', 'Offer a ride'],
    offered: ['You have no open rides.', '/customer/ridemate/offer', 'Offer a ride'],
    history: ['Finished and cancelled rides will appear here.'],
    updates: ['No updates yet.'],
  }[tab];

  return (
    <RideMateLayout>
      <h1 className="section-heading">My Rides</h1>
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="My rides">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams({ tab: id })}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${tab === id ? 'bg-ink text-white' : 'border border-slate-300 bg-white text-ink'}`}>
            {label}{counts[id] ? ` (${counts[id]})` : ''}
          </button>
        ))}
      </div>
      <div className="mt-5 space-y-3">
        {state.loading ? <div className="skeleton h-24 rounded-2xl" /> : state.error ? (
          <div className="card-surface p-6 text-center">
            <p className="text-sm font-semibold text-rose-800">{state.error}</p>
            <button type="button" onClick={load} className="btn-secondary mt-3">Try again</button>
          </div>
        ) : items.length ? items : (
          <div className="card-surface p-8 text-center">
            <p className="text-slate-700">{empty[0]}</p>
            {empty[1] ? <Link to={empty[1]} className="btn-primary mt-4">{empty[2]}</Link> : null}
          </div>
        )}
        {tab === 'updates' && unread ? <button type="button" onClick={readAll} className="btn-secondary">Mark all as read</button> : null}
      </div>
    </RideMateLayout>
  );
}
