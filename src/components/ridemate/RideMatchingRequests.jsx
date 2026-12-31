import { useState } from 'react';
import toast from 'react-hot-toast';
import { getRequestsForRide, inviteRideRequest } from '../../services/rideService';
import { formatRideTime } from '../../utils/rideFormat';

const away = (m) => (m < 500 ? 'on your route' : `about ${m / 1000} km from your route`);

// Passengers who asked for a ride along this route. Their places stay hidden until they book.
export default function RideMatchingRequests({ ride }) {
  const [list, setList] = useState(null);

  async function load() {
    const { data, error } = await getRequestsForRide(ride.id);
    if (error) toast.error(error);
    else setList(data);
  }
  async function invite(q) {
    const { error } = await inviteRideRequest(ride.id, q.request_id);
    if (error) toast.error(error);
    else { toast.success(`${q.passenger.name} has been told about your ride`); load(); }
  }

  if (!list) return <button type="button" onClick={load} className="mr-4 mt-2 text-sm font-bold text-ink hover:underline">Find passengers</button>;
  if (!list.length) return <p className="mt-2 text-sm text-slate-600">No one has asked for this route and time yet.</p>;
  return (
    <ul className="mt-3 space-y-2 border-t border-slate-200 pt-3" aria-label="Passengers going your way">
      {list.map((q) => (
        <li key={q.request_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span><strong className="text-ink">{q.passenger.name}</strong> &middot; {q.seats} seat{q.seats > 1 ? 's' : ''} &middot; {formatRideTime(q.wanted_at)}<br />
            <span className="text-slate-600">{q.trip_km} km. Gets in {away(q.pickup_walk_meters)}, gets off {away(q.drop_walk_meters)}.</span></span>
          {q.invited ? <span className="font-semibold text-emerald-800">Invited</span> : <button type="button" onClick={() => invite(q)} className="btn-secondary">Invite</button>}
        </li>
      ))}
    </ul>
  );
}
