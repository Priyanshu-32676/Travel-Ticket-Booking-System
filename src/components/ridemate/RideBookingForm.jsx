import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import RideLocationSelector from './RideLocationSelector';
import { getRideFlags, requestRideBooking } from '../../services/rideBookingService';
import { TWO_WHEELER_TYPES } from '../../services/rideVehicleService';

export default function RideBookingForm({ ride, initial = {} }) {
  const navigate = useNavigate();
  const twoWheeler = TWO_WHEELER_TYPES.includes(ride.vehicle_type);
  const maxSeats = twoWheeler ? 1 : Math.max(1, ride.remaining_seats ?? 1);
  const [pickup, setPickup] = useState(initial.pickup || null);
  const [drop, setDrop] = useState(initial.destination || null);
  const [seats, setSeats] = useState(Math.min(maxSeats, initial.requiredSeats || 1));
  const [note, setNote] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Same key on every retry, so a slow network cannot create two bookings.
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    getRideFlags().then((flags) => setOpen(Boolean(flags.bookings_enabled)));
  }, []);

  async function submit(e) {
    e.preventDefault();
    if (!pickup?.latitude || !drop?.latitude) { setError('Choose where you will get in and get off.'); return; }
    if (!agreed) { setError('Please confirm the safety points first.'); return; }
    setBusy(true);
    setError('');
    const { data, error: err } = await requestRideBooking({ rideId: ride.id, seats, pickup, drop, note, idempotencyKey: key.current });
    setBusy(false);
    if (err) setError(err);
    else navigate(`/customer/ridemate/bookings/${data.booking_id}`);
  }

  if (ride.my_booking_id) {
    return <Link to={`/customer/ridemate/bookings/${ride.my_booking_id}`} className="btn-primary w-full justify-center">View my booking</Link>;
  }
  if (open === null) return <div className="skeleton h-12 rounded-xl" />;
  if (!open) return <p className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700">Seat requests are not open yet. You can view rides, but you cannot book one right now.</p>;

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 p-4">
      <h2 className="text-base font-bold text-ink">{ride.instant_booking ? 'Book a seat' : 'Request a seat'}</h2>
      <RideLocationSelector value={pickup} onChange={setPickup} placeholder="Where will you get in?" ariaLabel="Your pickup" iconColor="#FF6B2C" />
      <RideLocationSelector value={drop} onChange={setDrop} placeholder="Where will you get off?" ariaLabel="Your drop" iconColor="#12B76A" />
      {twoWheeler ? <p className="text-xs text-slate-600">Two-wheelers carry one passenger. You must wear a helmet.</p> : (
        <label className="block text-sm font-semibold text-ink">
          Seats
          <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="field-input mt-1">
            {Array.from({ length: maxSeats }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      )}
      <label className="block text-sm font-semibold text-ink">
        Note for the driver (optional)
        <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="field-input mt-1" />
      </label>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1" />
        I will check the vehicle and number plate before I get in, and I will not pay for this ride through any outside link.
      </label>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <button type="submit" disabled={busy} className="btn-primary w-full justify-center">
        {busy ? 'Sending…' : ride.instant_booking ? 'Book seat' : 'Send request'}
      </button>
      <p className="text-xs text-slate-600">
        {ride.instant_booking ? 'Your seat is confirmed at once if your points are close to the route. Otherwise the driver decides.' : 'The driver decides. Your exact pickup point is shared only after they accept.'}
      </p>
    </form>
  );
}
