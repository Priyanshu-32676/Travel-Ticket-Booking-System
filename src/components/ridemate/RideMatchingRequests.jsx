import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { getRequestsForRide, inviteRideRequest } from '../../services/rideService';
import { LUGGAGE_LABELS, formatRideTime } from '../../utils/rideFormat';
import { Badge, Button, Failed, Person, Skeleton, useLoad } from './ui';

const away = (m) => (m < 500 ? 'on your route' : `about ${m / 1000} km from your route`);

// Passengers who asked for a ride along this route. Their places stay hidden until they book.
export default function RideMatchingRequests({ ride }) {
  const { loading, data, error, reload } = useLoad(useCallback(() => getRequestsForRide(ride.id), [ride.id]));
  const [busy, setBusy] = useState('');

  async function invite(q) {
    setBusy(q.request_id);
    const { error: failed } = await inviteRideRequest(ride.id, q.request_id);
    setBusy('');
    if (failed) toast.error(failed);
    else { toast.success(`${q.passenger.name} has been told about your ride`); reload(); }
  }

  if (loading) return <Skeleton n={1} className="h-24" />;
  if (error) return <Failed message={error} onRetry={reload} />;
  if (!data.length) return <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">No one has asked for this route and time yet. We cannot show requests that do not fit your seats, luggage space or vehicle.</p>;
  return (
    <ul className="space-y-3" aria-label="Passengers going your way">
      {data.map((q) => (
        <li key={q.request_id} className="rounded-2xl bg-slate-50 p-4 text-sm ring-1 ring-inset ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Person person={q.passenger} />
            {q.declined ? <Badge>Declined</Badge> : q.invited ? <Badge tone="green">Invited</Badge> : <Button small busy={busy === q.request_id} onClick={() => invite(q)}>Invite</Button>}
          </div>
          <p className="mt-3 text-slate-700"><strong className="text-ink">{q.seats} seat{q.seats > 1 ? 's' : ''}</strong> &middot; {formatRideTime(q.wanted_at)} &middot; {q.trip_km} km{q.luggage && q.luggage !== 'none' ? ` · ${LUGGAGE_LABELS[q.luggage]}` : ''}</p>
          <p className="text-slate-600">Gets in {away(q.pickup_walk_meters)}, gets off {away(q.drop_walk_meters)}.</p>
          {q.notes ? <p className="mt-1 text-slate-700">&ldquo;{q.notes}&rdquo;</p> : null}
        </li>
      ))}
    </ul>
  );
}
