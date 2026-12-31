import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RideLocationSelector from './RideLocationSelector';
import { Button, Card, CheckRow, Counter, Field, Notice, RouteLine, Skeleton, Steps } from './ui';
import { getRideFlags, requestRideBooking } from '../../services/rideBookingService';
import { getRideContributions, rideCostPaise, rupees } from '../../services/ridePaymentService';
import { formatClock, formatDay, isTwoWheeler } from '../../utils/rideFormat';

const STEPS = ['Pickup and drop', 'Seats', 'Review'];

export default function RideBookingForm({ ride, initial = {} }) {
  const navigate = useNavigate();
  const twoWheeler = isTwoWheeler(ride.vehicle_type);
  const maxSeats = twoWheeler ? 1 : Math.max(1, ride.remaining_seats ?? 1);
  const [pickup, setPickup] = useState(initial.pickup || null);
  const [drop, setDrop] = useState(initial.destination || null);
  const [seats, setSeats] = useState(Math.min(maxSeats, initial.requiredSeats || 1));
  const [note, setNote] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [step, setStep] = useState(1);
  const [open, setOpen] = useState(null);
  const [share, setShare] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Same key on every retry, so a slow network cannot create two bookings.
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    // Wait for the share as well: nobody should book before seeing what it costs.
    Promise.all([getRideFlags(), getRideContributions([ride.id])]).then(([flags, shares]) => {
      setShare(shares ? shares[ride.id] : null);
      setOpen(Boolean(flags.bookings_enabled));
    });
  }, [ride.id]);

  function next() {
    const missing = step === 1 && (!pickup?.latitude || !drop?.latitude);
    setError(missing ? 'Choose where you will get in and get off.' : '');
    if (!missing) setStep(step + 1);
  }
  async function submit() {
    if (busy) return;
    if (!agreed) { setError('Please confirm the safety points first.'); return; }
    setBusy(true);
    setError('');
    const { data, error: err } = await requestRideBooking({ rideId: ride.id, seats, pickup, drop, note, idempotencyKey: key.current });
    setBusy(false);
    if (err) setError(err);
    else navigate(`/customer/ridemate/bookings/${data.booking_id}`, { replace: true, state: { justSent: true } });
  }

  if (ride.my_booking_id) return <Card title="You have asked for a seat" text="Open your booking to see the answer, chat or cancel."><Button to={`/customer/ridemate/bookings/${ride.my_booking_id}`} className="w-full">View my booking</Button></Card>;
  if (open === null) return <Skeleton n={1} className="h-40" />;
  if (!open) return <Notice title="Seat requests are not open yet">You can look at rides, but nobody can book a seat right now.</Notice>;
  if (share === null) return <Notice tone="amber" role="alert" title="We could not check what this ride costs">Please reload the page before you book.</Notice>;

  const verb = ride.instant_booking ? 'Book seat' : 'Send request';
  return (
    <Card title={ride.instant_booking ? 'Book a seat' : 'Request a seat'} id="book" className="scroll-mt-24">
      <Steps steps={STEPS} current={step} onGo={(n) => { setError(''); setStep(n); }} />
      <div className="space-y-4">
        {step === 1 ? (
          <>
            <RideLocationSelector value={pickup} onChange={setPickup} placeholder="Where will you get in?" ariaLabel="Your pickup" />
            <RideLocationSelector value={drop} onChange={setDrop} placeholder="Where will you get off?" ariaLabel="Your drop" kind="destination" />
            <p className="text-sm text-slate-600">Choose places on or near the route. Your exact pickup point is shared with the driver only after your seat is confirmed.</p>
          </>
        ) : null}
        {step === 2 ? (
          <>
            {twoWheeler ? <Notice>Two-wheelers carry one passenger. You must wear a helmet.{ride.helmet_available ? ' The driver brings a spare one.' : ' Bring your own.'}</Notice>
              : <Counter label="Seats" text={`${maxSeats} available`} value={seats} max={maxSeats} onChange={setSeats} />}
            <Field label="Note for the driver (optional)" hint="Do not share phone numbers here."><textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="rm-input" /></Field>
          </>
        ) : null}
        {step === 3 ? (
          <>
            <RouteLine from={pickup?.displayName} to={drop?.displayName} />
            <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 text-sm">
              <div><dt className="text-slate-600">Ride starts</dt><dd className="font-semibold text-ink">{ride.departure_at ? `${formatDay(ride.departure_at)}, ${formatClock(ride.departure_at)}` : '—'}</dd></div>
              <div><dt className="text-slate-600">Seats</dt><dd className="font-semibold text-ink">{seats}</dd></div>
              <div className="col-span-2"><dt className="text-slate-600">Cost</dt>
                <dd className="text-slate-700">{share ? <><strong className="text-ink">At most {rupees(rideCostPaise(share, seats))}</strong>: {rupees(share.share_paise * seats)} petrol and toll share for the driver, {rupees(share.fee_paise * seats)} platform fee and {rupees(share.transaction_paise)} transaction fee. If you travel only part of the route, you pay less. You pay on your booking page after your seat is confirmed.</> : <strong className="text-ink">Free</strong>}</dd></div>
            </dl>
            <CheckRow checked={agreed} onChange={setAgreed} label="I will check the vehicle and its number plate before I get in" text="I will not pay for this ride through any outside link." />
            <p className="text-sm text-slate-600">{ride.instant_booking ? 'Your seat is confirmed at once if your points are close to the route. Otherwise the driver decides.' : 'This is a request. Your seat is confirmed only when the driver accepts it.'}</p>
          </>
        ) : null}
        {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
        <div className="flex gap-3">
          {step > 1 ? <Button variant="secondary" disabled={busy} onClick={() => { setError(''); setStep(step - 1); }}>Back</Button> : null}
          {step < 3 ? <Button className="flex-1" onClick={next}>Continue</Button> : <Button className="flex-1" busy={busy} onClick={submit}>{busy ? 'Sending…' : verb}</Button>}
        </div>
      </div>
    </Card>
  );
}
