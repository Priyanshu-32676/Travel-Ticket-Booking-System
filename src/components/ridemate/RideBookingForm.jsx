import { useEffect, useRef, useState } from 'react';
import { buzz } from '../../utils/haptics';
import { useNavigate } from 'react-router-dom';
import { FareDetails, Lines, TOLL } from './RideFare';
import RideLocationSelector from './RideLocationSelector';
import { Button, Card, CheckList, Counter, Field, Notice, RouteLine, Skeleton, Steps, everyPoint } from './ui';
import { consentPoints } from '../../content/ridemate/consent';
import { getRideFlags, requestRideBooking } from '../../services/rideBookingService';
import { getRideContributions, rideCostPaise, rideFeesPaise, rideTaxPaise, rupees } from '../../services/ridePaymentService';
import { formatClock, formatDay, isTwoWheeler } from '../../utils/rideFormat';

const POINTS = consentPoints('booking');
const INSURANCE = {
  not_confirmed: 'Insurance: a person has read the driver’s policy document. We have not confirmed the cover with the insurer, and it may not cover passengers.',
  confirmed: 'Insurance: the insurer has confirmed to us that the vehicle’s policy is valid. This is no promise that a claim is paid.',
};
const STEPS = ['Pickup and drop', 'Seats', 'Review'];

export default function RideBookingForm({ ride, initial = {} }) {
  const navigate = useNavigate();
  const twoWheeler = isTwoWheeler(ride.vehicle_type);
  const maxSeats = twoWheeler ? 1 : Math.max(1, ride.remaining_seats ?? 1);
  const [pickup, setPickup] = useState(initial.pickup || null);
  const [drop, setDrop] = useState(initial.destination || null);
  const [seats, setSeats] = useState(Math.min(maxSeats, initial.requiredSeats || 1));
  const [note, setNote] = useState('');
  const [ticked, setTicked] = useState([]);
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
    if (!everyPoint(POINTS, ticked)) { setError('Please read and confirm every point.'); return; }
    setBusy(true);
    setError('');
    const { data, error: err } = await requestRideBooking({ rideId: ride.id, seats, pickup, drop, note, idempotencyKey: key.current });
    setBusy(false);
    buzz(err ? 'warn' : 'done');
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
                <dd className="text-slate-700">{share ? <><strong className="text-ink">At most {rupees(rideCostPaise(share, seats))}</strong>. {share.timing === 'direct' ? `You pay our fee of ${rupees(rideFeesPaise(share, seats))} on your booking page after your seat is confirmed, and the fuel share of ${rupees(share.share_paise * seats)} to the driver by UPI after the ride.` : share.timing === 'before' ? 'You pay on your booking page after your seat is confirmed.' : 'You pay after the ride, on your booking page. Nothing is charged now.'} If you travel only part of the route, or more people join, you pay less.</> : <strong className="text-ink">Free</strong>}</dd></div>
            </dl>
            {share ? (
              <>
                <div className="rounded-2xl p-4 ring-1 ring-inset ring-slate-200">
                  <Lines rows={[['Fuel share for the driver', rupees(share.share_paise * seats)], ['Platform fee', rupees(share.fee_paise * seats)], ['Fixed fee', rupees(share.transaction_paise)], rideTaxPaise(share, seats) ? ['Tax on the fees', rupees(rideTaxPaise(share, seats))] : null]} total={['You pay at most', rupees(rideCostPaise(share, seats))]} />
                  <p className="mt-3 text-sm text-slate-600">{TOLL}</p>
                </div>
                {share.fare ? <FareDetails fare={share.fare} share={share.share_paise} /> : null}
              </>
            ) : null}
            <div className="rounded-2xl p-4 text-sm ring-1 ring-inset ring-slate-200">
              <h3 className="font-semibold text-ink">If plans change</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
                <li>You can cancel until the ride starts. There is no cancellation fee.</li>
                <li>{share ? share.timing === 'direct' ? 'If the ride does not take place, you get our fee back in full and owe the driver nothing.' : share.timing === 'before' ? 'If you paid and the ride does not take place, you get back everything, with our fees.' : 'You pay after the ride. If the ride does not take place, you pay nothing.' : 'Nothing is charged for this ride.'}</li>
                <li>If you do not come, the driver can mark a no-show. You can question it for 14 days.</li>
              </ul>
              <p className="mt-2 text-slate-700">{INSURANCE[ride.insurance?.cover] ?? INSURANCE.not_confirmed}</p>
            </div>
            <CheckList points={POINTS} ticked={ticked} onChange={setTicked} label="Before you ask for a seat" />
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
