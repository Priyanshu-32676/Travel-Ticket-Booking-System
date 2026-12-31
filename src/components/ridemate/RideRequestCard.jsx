import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import RideStatusBadge from './RideStatusBadge';
import { Badge, Button, Counter, Person, RouteLine, Sheet, ask } from './ui';
import { consentPoints } from '../../content/ridemate/consent';
import { acceptRideInvite, cancelPassengerRideRequest, declineRideInvite, updatePassengerRideRequest } from '../../services/rideService';
import { VEHICLE_LABELS, formatClock, formatDay, formatKm } from '../../utils/rideFormat';

const place = (name, address, lat, lon) => ({ displayName: name, formattedAddress: address, latitude: lat, longitude: lon });
export const requestStatus = (q) => (q.status === 'OPEN' && new Date(q.expires_at) <= Date.now() ? 'EXPIRED' : q.status);

// One passenger request: how far it has come, the drivers who offered a seat, and what can be done now.
export default function RideRequestCard({ request: q, invites, onChange }) {
  const [seats, setSeats] = useState(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const keys = useRef({}); // one key for each offer, so a second tap cannot make a second booking
  const status = requestStatus(q);
  const open = status === 'OPEN';
  const state = { pickup: place(q.pickup_name, q.pickup_address, q.pickup_lat, q.pickup_lon), destination: place(q.destination_name, q.destination_address, q.destination_lat, q.destination_lon), requiredSeats: q.required_seats };
  const stages = [['Sent', true], ['Shown to drivers on this route', true], [invites.length ? `${invites.length} driver${invites.length > 1 ? 's' : ''} offered a seat` : 'Waiting for a driver', invites.length > 0], ['You book the seat', false]];

  async function act(run, done) {
    setBusy(true);
    const { error } = await run();
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success(done);
    onChange();
  }
  async function cancel() {
    if (await ask({ title: 'Cancel this request?', text: 'Drivers will no longer see it.', confirm: 'Cancel request', cancel: 'Keep it', danger: true })) act(() => cancelPassengerRideRequest(q.id), 'Request cancelled');
  }
  async function accept(v) {
    const places = [v.suggested_pickup ? `You get in at ${v.suggested_pickup}.` : 'You get in at the pickup of your request.', v.suggested_drop ? `You get off at ${v.suggested_drop}.` : 'You get off at the destination of your request.'].join(' ');
    if (!await ask({ title: `Take the seat with ${v.driver?.name ?? 'this driver'}?`, text: `${formatDay(v.departure_at)}, ${formatClock(v.departure_at)}, ${q.required_seats} seat${q.required_seats > 1 ? 's' : ''}. ${places} This shares a trip, it does not hire a taxi. You can cancel free of charge until the ride starts.`, points: consentPoints('booking'), confirm: 'Take this seat' })) return;
    keys.current[v.ride_id] ??= crypto.randomUUID();
    setBusy(true);
    const { data, error } = await acceptRideInvite(q.id, v.ride_id, keys.current[v.ride_id]);
    setBusy(false);
    if (error) { toast.error(error); onChange(); return; }
    toast.success(data.status === 'CONFIRMED' ? 'Your seat is confirmed' : 'The driver has been asked');
    navigate(`/customer/ridemate/bookings/${data.booking_id}`);
  }
  async function decline(v) {
    if (await ask({ title: `Decline ${v.driver?.name ?? 'this driver'}?`, text: 'The driver cannot offer you this ride again.', confirm: 'Decline', danger: true })) act(() => declineRideInvite(q.id, v.ride_id), 'Offer declined');
  }

  return (
    <article className="rm-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-600">{formatDay(q.desired_departure_at)}, {formatClock(q.desired_departure_at)} &middot; {q.required_seats} seat{q.required_seats > 1 ? 's' : ''}</p>
        <RideStatusBadge status={status} />
      </div>
      <RouteLine from={q.pickup_name} to={q.destination_name} />
      {open ? (
        <ol className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">
          {stages.map(([label, done]) => (
            <li key={label} className={`flex items-center gap-2 sm:items-start ${done ? 'font-semibold text-ink' : 'text-slate-600'}`}>
              <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${done ? 'bg-emerald-700 text-white' : 'border-2 border-slate-300'}`}>{done ? <Check className="h-3 w-3" /> : null}</span>{label}
            </li>
          ))}
        </ol>
      ) : null}
      {open && invites.length ? (
        <ul aria-label="Drivers who offered a seat" className="mt-4 space-y-3">
          {invites.map((v) => (
            <li key={v.ride_id} className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-3"><Person person={v.driver} />{v.instant_booking ? <Badge tone="green">Confirmed at once</Badge> : null}</div>
              <p className="mt-3 text-sm text-slate-700">Leaves {formatDay(v.departure_at)}, {formatClock(v.departure_at)} from {v.pickup_name} to {v.destination_name}. {v.vehicle} ({VEHICLE_LABELS[v.vehicle_type] ?? 'vehicle'}), {v.remaining_seats} seat{v.remaining_seats === 1 ? '' : 's'} left.</p>
              {v.suggested_pickup || v.suggested_drop ? <dl className="mt-2 text-sm text-slate-700">{v.suggested_pickup ? <div><dt className="inline font-semibold text-ink">Suggested pickup: </dt><dd className="inline">{v.suggested_pickup}, {formatKm(v.pickup_walk_meters)} from yours</dd></div> : null}{v.suggested_drop ? <div><dt className="inline font-semibold text-ink">Suggested drop: </dt><dd className="inline">{v.suggested_drop}, {formatKm(v.drop_walk_meters)} from yours</dd></div> : null}</dl> : null}
              {v.note ? <p className="mt-2 text-sm text-slate-700">&ldquo;{v.note}&rdquo;</p> : null}
              <div className="mt-3 flex flex-wrap gap-2"><Button small busy={busy} onClick={() => accept(v)}>Take this seat</Button><Button small variant="secondary" to={`/customer/ridemate/rides/${v.ride_id}`} state={state}>See ride</Button><Button small variant="quiet" disabled={busy} onClick={() => decline(v)}>Decline</Button></div>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <p className="mr-auto text-sm text-slate-600">Ends {formatDay(q.expires_at)}, {formatClock(q.expires_at)}</p>
          <Button small variant="quiet" onClick={() => setSeats(q.required_seats)}>Change seats</Button>
          <Button small variant="quiet" className="!text-rose-700" busy={busy} onClick={cancel}>Cancel Request</Button>
        </div>
      ) : null}
      {status === 'MATCHED' && q.matched_booking_id ? <div className="mt-4 border-t border-slate-100 pt-3"><Button small to={`/customer/ridemate/bookings/${q.matched_booking_id}`}>Open booking</Button></div> : null}
      <Sheet open={seats !== null} title="Change seats" onClose={() => setSeats(null)} footer={<Button className="flex-1" busy={busy} onClick={() => { act(() => updatePassengerRideRequest(q.id, { requiredSeats: seats }), 'Request updated'); setSeats(null); }}>Save</Button>}>
        <Counter label="Seats you need" value={seats ?? 1} max={6} onChange={setSeats} />
      </Sheet>
    </article>
  );
}
