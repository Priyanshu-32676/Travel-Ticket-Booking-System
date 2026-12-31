import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { updateRide } from '../../services/rideService';
import { formatRideTime, istInput } from '../../utils/rideFormat';
import { Button, Card, Counter, Field, Notice, PageTitle, RouteLine } from './ui';

const MINUTES = [0, 5, 10, 15, 20, 30, 45, 60];

// A ride that somebody has asked to join: the route, the vehicle and the comfort choices are a promise now.
export default function RideBookedEdit({ ride: r, capacity }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ time: istInput(r.departure_at), seats: r.seats, waiting: r.waiting_minutes, notes: r.notes ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const moved = form.time !== istInput(r.departure_at);

  async function save(e) {
    e.preventDefault();
    if (!form.time) { setError('Choose a time.'); return; }
    setBusy(true);
    const { data, error: failed } = await updateRide(r.id, { departureAt: moved ? new Date(`${form.time}:00+05:30`).toISOString() : null, seatsOffered: form.seats, waitingTimeMinutes: form.waiting, notes: form.notes });
    setBusy(false);
    if (failed) { setError(failed); return; }
    toast.success(data?.told ? `Saved. ${data.told} passenger${data.told === 1 ? ' was' : 's were'} told the new time.` : 'Saved');
    navigate('/customer/ridemate/rides?tab=offered');
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle back={{ to: '/customer/ridemate/rides?tab=offered', label: 'Rides I offer' }} title="Change your ride" text={`Ride ${r.ride_reference}`} />
      <Card>
        <RouteLine from={r.pickup.name} to={r.destination.name} stops={r.stops.map((s) => s.name)} />
        <Notice className="mt-4" title="Someone has asked for a seat">The route, the vehicle and the comfort choices stay as they are. To change them, cancel this ride and offer a new one.</Notice>
        <form onSubmit={save} className="mt-5 space-y-4">
          <Field label="Departure (IST)" hint={`You can move it by up to 30 minutes in total. Now ${formatRideTime(r.departure_at)}. Passengers are told at once.`}><input type="datetime-local" required value={form.time} onChange={(e) => set({ time: e.target.value })} className="rm-input" /></Field>
          <Counter label="Seats you offer" name="seats offered" value={form.seats} max={Math.max(form.seats, (capacity || 0) - r.occupants)} onChange={(seats) => set({ seats })} />
          <Field label="Waiting time at pickup" hint="You can wait longer than you promised, not shorter."><select value={form.waiting} onChange={(e) => set({ waiting: Number(e.target.value) })} className="rm-input">{[...new Set([r.waiting_minutes, ...MINUTES])].sort((a, b) => a - b).filter((m) => m >= r.waiting_minutes).map((m) => <option key={m} value={m}>{m ? `${m} minutes` : 'I cannot wait'}</option>)}</select></Field>
          <Field label="Notes for passengers"><textarea rows={3} maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className="rm-input" /></Field>
          {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
          <Button type="submit" busy={busy} className="w-full">Save changes</Button>
        </form>
      </Card>
    </div>
  );
}
