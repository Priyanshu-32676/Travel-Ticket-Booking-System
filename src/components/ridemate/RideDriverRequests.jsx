import toast from 'react-hot-toast';
import { getMySentRideInvites, getNearbyRideRequests, withdrawRideInvite } from '../../services/rideService';
import { LUGGAGE_LABELS, VEHICLE_LABELS, formatRideTime } from '../../utils/rideFormat';
import RideNear from './RideNear';
import { Badge, Button, Failed, Person, ask, useLoad } from './ui';

const STATE = { PENDING: ['amber', 'Waiting for an answer'], ACCEPTED: ['green', 'Accepted'], DECLINED: ['grey', 'Declined'], WITHDRAWN: ['grey', 'Withdrawn'], CLOSED: ['grey', 'No longer open'] };

// The seats this driver offered to passengers, and what became of them.
export function RideSentOffers() {
  const { loading, data, error, reload } = useLoad(getMySentRideInvites);
  async function withdraw(v) {
    if (!await ask({ title: `Withdraw your offer to ${v.passenger.name}?`, text: 'They can no longer accept it.', confirm: 'Withdraw', danger: true })) return;
    const { error: failed } = await withdrawRideInvite(v.request_id, v.ride_id);
    if (failed) toast.error(failed); else toast.success('Offer withdrawn');
    reload();
  }
  if (loading) return null;
  if (error) return <Failed message={error} onRetry={reload} />;
  if (!data.length) return null;
  return (
    <section aria-labelledby="sent-offers">
      <h2 id="sent-offers" className="rm-h2 mb-3">Seats I offered</h2>
      <ul className="rm-card divide-y divide-slate-100 px-4 sm:px-5">
        {data.slice(0, 10).map((v) => (
          <li key={`${v.request_id}${v.ride_id}`} className="py-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3"><Person person={v.passenger} /><Badge tone={STATE[v.state]?.[0]}>{STATE[v.state]?.[1]}</Badge></div>
            <p className="mt-2 text-slate-700">{v.seats} seat{v.seats > 1 ? 's' : ''} on {v.pickup_name} to {v.destination_name}, {formatRideTime(v.departure_at)}</p>
            {v.suggested_pickup || v.suggested_drop ? <p className="text-slate-600">You suggested{v.suggested_pickup ? ` pickup at ${v.suggested_pickup}` : ''}{v.suggested_pickup && v.suggested_drop ? ' and' : ''}{v.suggested_drop ? ` drop at ${v.suggested_drop}` : ''}.</p> : null}
            {v.state === 'PENDING' ? <Button small variant="quiet" className="-ml-3 mt-1 !text-rose-700" onClick={() => withdraw(v)}>Withdraw offer</Button> : v.booking_id ? <Button small variant="quiet" className="-ml-3 mt-1" to={`/customer/ridemate/bookings/${v.booking_id}`}>Open booking</Button> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RideNearbyPassengers() {
  return (
    <RideNear id="near-passengers" title="Passengers near you" what="ride requests" button="Show requests near me" none="Nobody asked for a ride here in the next 7 days." fetcher={getNearbyRideRequests}
      after={<p className="mt-3 text-sm text-slate-600">Names and places stay hidden. Publish a ride on that way, then offer the seat under Find passengers.</p>}>
      {(q) => (
        <li key={q.request_id} className="rm-card p-4 text-sm">
          <p className="font-semibold text-ink">{q.seats} seat{q.seats > 1 ? 's' : ''}, about {q.trip_km} km {q.heading}</p>
          <p className="mt-1 text-slate-700">{formatRideTime(q.wanted_at)}, up to {q.flex_minutes / 60} hour{q.flex_minutes > 60 ? 's' : ''} earlier or later</p>
          <p className="text-slate-600">Starts about {q.distance_km} km from you{q.vehicle ? `. Wants a ${(VEHICLE_LABELS[q.vehicle] ?? q.vehicle).toLowerCase()}` : ''}{q.luggage && q.luggage !== 'none' ? `. Luggage: ${LUGGAGE_LABELS[q.luggage]}` : ''}.</p>
        </li>
      )}
    </RideNear>
  );
}
