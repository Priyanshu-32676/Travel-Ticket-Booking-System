import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { getRequestsForRide, inviteRideRequest, withdrawRideInvite } from '../../services/rideService';
import { LUGGAGE_LABELS, formatRideTime } from '../../utils/rideFormat';
import RideLocationSelector from './RideLocationSelector';
import { Badge, Button, Failed, Field, Notice, Person, Skeleton, useLoad } from './ui';

const away = (m) => (m < 500 ? 'on your route' : `about ${m / 1000} km from your route`);
const spot = (p) => (p?.latitude ? { name: p.displayName, lat: p.latitude, lon: p.longitude } : null);

// Passengers who asked for a ride along this route. Their places stay hidden until they book.
export default function RideMatchingRequests({ ride }) {
  const { loading, data, error, reload } = useLoad(useCallback(() => getRequestsForRide(ride.id), [ride.id]));
  const [busy, setBusy] = useState('');
  const [plan, setPlan] = useState(null); // { id, pickup, drop, note, error }: a better meeting point before the offer is sent

  async function act(q, promise, done) {
    setBusy(q.request_id);
    const { error: failed } = await promise;
    setBusy('');
    if (failed) { if (plan) setPlan({ ...plan, error: failed }); else toast.error(failed); return; }
    toast.success(done);
    setPlan(null);
    reload();
  }
  const told = (q) => `${q.passenger.name} has been told about your ride`;

  if (loading) return <Skeleton n={1} className="h-24" />;
  if (error) return <Failed message={error} onRetry={reload} />;
  if (!data.length) return <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">No one has asked for this route and time yet. We cannot show requests that do not fit your seats, luggage space or vehicle.</p>;
  return (
    <ul className="space-y-3" aria-label="Passengers going your way">
      {data.map((q) => (
        <li key={q.request_id} className="rounded-2xl bg-slate-50 p-4 text-sm ring-1 ring-inset ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3"><Person person={q.passenger} />{q.declined ? <Badge>Declined</Badge> : q.invited ? <Badge tone="green">Invited</Badge> : null}</div>
          <p className="mt-3 text-slate-700"><strong className="text-ink">{q.seats} seat{q.seats > 1 ? 's' : ''}</strong> &middot; {formatRideTime(q.wanted_at)} &middot; {q.trip_km} km{q.luggage && q.luggage !== 'none' ? ` · ${LUGGAGE_LABELS[q.luggage]}` : ''}</p>
          <p className="text-slate-600">Gets in {away(q.pickup_walk_meters)}, gets off {away(q.drop_walk_meters)}.</p>
          {q.notes ? <p className="mt-1 text-slate-700">&ldquo;{q.notes}&rdquo;</p> : null}
          {plan?.id === q.request_id ? (
            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
              <p className="text-slate-700">Suggest places within 1 km of your route. Leave a field empty to use the place in the request.</p>
              <RideLocationSelector value={plan.pickup} onChange={(pickup) => setPlan({ ...plan, pickup })} placeholder="Meet at" ariaLabel="Suggested pickup" />
              <RideLocationSelector value={plan.drop} onChange={(drop) => setPlan({ ...plan, drop })} placeholder="Drop at" ariaLabel="Suggested drop" kind="destination" />
              <Field label="Note (optional)" hint="Do not write your phone number."><input maxLength={200} value={plan.note} onChange={(e) => setPlan({ ...plan, note: e.target.value })} className="rm-input" /></Field>
              {plan.error ? <Notice tone="red" role="alert">{plan.error}</Notice> : null}
              <div className="flex gap-2"><Button small busy={busy === q.request_id} onClick={() => act(q, inviteRideRequest(ride.id, q.request_id, { pickup: spot(plan.pickup), drop: spot(plan.drop), note: plan.note.trim() }), told(q))}>Send offer</Button><Button small variant="secondary" onClick={() => setPlan(null)}>Back</Button></div>
            </div>
          ) : q.declined ? null : q.invited ? (
            <Button small variant="quiet" className="-ml-3 mt-1 !text-rose-700" busy={busy === q.request_id} onClick={() => act(q, withdrawRideInvite(q.request_id, ride.id), 'Offer withdrawn')}>Withdraw offer</Button>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2"><Button small busy={busy === q.request_id} onClick={() => act(q, inviteRideRequest(ride.id, q.request_id), told(q))}>Invite</Button><Button small variant="secondary" onClick={() => setPlan({ id: q.request_id, pickup: null, drop: null, note: '', error: '' })}>Suggest a meeting point</Button></div>
          )}
        </li>
      ))}
    </ul>
  );
}
