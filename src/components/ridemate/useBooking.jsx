import { useCallback, useContext, useEffect, useState } from 'react';
import { Navigation } from 'lucide-react';
import toast from 'react-hot-toast';
import { buzz } from '../../utils/haptics';
import { AuthContext } from '../../context/AuthContext';
import { stopsChanged } from '../../services/liveSharing';
import {
  advanceRideBooking, cancelRideBooking, getRideBooking, getRideFlags, getRideTimeline, issueRideStartCode, respondRideBooking, subscribeToRideBooking, verifyRideStartCode,
} from '../../services/rideBookingService';
import { reportDriverAbsent } from '../../services/rideNoticeService';
import { ACTIVE_BOOKING, formatClock } from '../../utils/rideFormat';
import { Button, Field, ask } from './ui';

// One booking with everything that can be done with it. The booking page and the live trip use the same rules.
const WHAT_NEXT = {
  passenger: {
    REQUESTED: 'The driver has not answered yet. Your seat is not confirmed.', CONFIRMED: 'Your seat is confirmed. Agree on the exact meeting point in the chat.',
    DRIVER_ARRIVED: 'The driver says they are at the pickup. Check the number plate, then tell them your start code.', IN_PROGRESS: 'You are on the way. Share your trip with someone you trust.',
  },
  driver: {
    REQUESTED: 'This passenger wants a seat. Accept or decline.', CONFIRMED: 'Seat confirmed. Tell the passenger when you set off and when you are at the pickup.',
    DRIVER_ARRIVED: 'Ask the passenger for the start code before you drive.', IN_PROGRESS: 'Drive safely. Tap below after the passenger has got off.',
  },
};

export function useBooking(bookingId) {
  const userId = useContext(AuthContext)?.user?.id;
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [flags, setFlags] = useState({});
  const [timeline, setTimeline] = useState([]);
  const [connected, setConnected] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [entered, setEntered] = useState('');
  const load = useCallback(async () => {
    const [{ data, error: err }, history] = await Promise.all([getRideBooking(bookingId), getRideTimeline(bookingId)]);
    if (data) { setBooking(data); setError(''); } else setError(err);
    setTimeline(history?.data ?? []);
  }, [bookingId]);
  const rideId = booking?.ride_id;
  const active = ACTIVE_BOOKING.includes(booking?.status);
  useEffect(() => { load(); getRideFlags().then(setFlags); }, [load]);
  useEffect(() => {
    if (!rideId || !userId) return undefined;
    return subscribeToRideBooking({ bookingId, userId, onMessage: load, onUpdate: load, onState: setConnected });
  }, [bookingId, rideId, userId, load]);
  useEffect(() => { // catch up after a lost connection, and ask by hand while it is down
    const seen = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(() => { setNow(Date.now()); if (!connected) load(); }, 15000);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', load);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); window.removeEventListener('online', load); };
  }, [connected, load]);

  async function run(action, success) {
    if (busy) return null;
    setBusy(true);
    const { data, error: err } = await action();
    setBusy(false);
    buzz(err ? 'warn' : 'done');
    if (err) { toast.error(err); return null; }
    if (success) toast.success(success);
    load();
    return data;
  }
  async function getCode() {
    const data = await run(() => issueRideStartCode(bookingId));
    if (data) setCode(data.code);
  }
  async function checkCode(e) {
    e.preventDefault();
    const data = await run(() => verifyRideStartCode(bookingId, entered));
    if (!data) return;
    setEntered('');
    if (data.verified) toast.success('Code matched. Ride started.');
    else toast.error(data.message);
  }
  async function cancel() {
    const reason = await ask({ title: 'Cancel this booking?', text: `${booking.other?.name ?? 'The other person'} is told at once and sees your reason.`, input: { label: 'Why are you cancelling?', min: 3 }, confirm: 'Cancel booking', cancel: 'Keep it', danger: true });
    if (reason) run(() => cancelRideBooking(bookingId, reason), 'Booking cancelled').then(() => stopsChanged(rideId));
  }
  async function decline() {
    if (await ask({ title: 'Decline this passenger?', text: 'They are told that the seat is not available.', confirm: 'Decline', danger: true })) run(() => respondRideBooking(bookingId, false), 'Request declined');
  }
  async function absent() {
    if (await ask({ title: 'Did the driver not come?', text: 'This closes the booking, and you pay nothing. Our team looks at it, and the driver can say what happened. Try the chat first if the driver may only be late.', confirm: 'The driver did not come', cancel: 'Wait longer', danger: true })) run(() => reportDriverAbsent(bookingId), 'Booking closed. Our team will look at it.');
  }

  if (!booking) return { booking, error, load };
  const { status } = booking, driver = booking.role === 'driver';
  const noShowFrom = booking.arrived_at ? Math.max(new Date(booking.arrived_at).getTime(), new Date(booking.departure_at).getTime()) + (booking.waiting_time_minutes ?? 0) * 60000 : Infinity;
  const onTheWay = status === 'CONFIRMED' && booking.on_the_way_at;
  const next = onTheWay ? (driver ? 'The passenger knows that you are on the way. Tap I have arrived when you are at the pickup.' : `The driver is on the way since ${formatClock(booking.on_the_way_at)}. Be ready at the pickup.`) : WHAT_NEXT[booking.role]?.[status];
  const maySetOff = driver && status === 'CONFIRMED' && !onTheWay && now >= new Date(booking.departure_at).getTime() - 3 * 3600000;
  const absentFrom = new Date(booking.departure_at).getTime() + Math.max(15, booking.waiting_time_minutes ?? 0) * 60000;
  return { booking, error, load, flags, timeline, connected, now, busy, run, status, driver, active, next, noShowFrom, maySetOff, absentFrom, code, getCode, entered, setEntered, checkCode, cancel, decline, absent, hasActions: active && (driver || ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status)) };
}

// What this person can do now, in the order of a ride.
export function BookingActions({ of: b, big = false }) {
  const { booking, status, driver, busy, run, now, code, entered } = b, id = booking.id, tall = big ? ' !min-h-[52px] !text-base' : '';
  return (
    <>
      {driver && status === 'REQUESTED' ? <div className="flex gap-3"><Button className="flex-1" busy={busy} onClick={() => run(() => respondRideBooking(id, true), 'Passenger accepted').then(() => stopsChanged(booking.ride_id))}>Accept</Button><Button variant="secondary" className="flex-1" disabled={busy} onClick={b.decline}>Decline</Button></div> : null}
      {b.maySetOff ? <Button className={`mb-3 w-full${tall}`} icon={Navigation} busy={busy} onClick={() => run(() => advanceRideBooking(id, 'DRIVER_ARRIVING'), 'Passenger told')}>I am on the way</Button> : null}
      {driver && status === 'CONFIRMED' ? <Button variant={b.maySetOff ? 'secondary' : 'primary'} className={`w-full${tall}`} busy={busy} onClick={() => run(() => advanceRideBooking(id, 'DRIVER_ARRIVED'), 'Passenger told')}>I have arrived</Button> : null}
      {driver && status === 'DRIVER_ARRIVED' ? (
        <form onSubmit={b.checkCode} className="space-y-3">
          <Field label="6-digit start code"><input value={entered} onChange={(e) => b.setEntered(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="off" enterKeyHint="go" className="rm-input text-center !text-2xl font-bold tracking-[0.4em]" /></Field>
          <Button type="submit" className={`w-full${tall}`} busy={busy} disabled={entered.length !== 6}>Start ride</Button>
          {now >= b.noShowFrom ? <Button variant="secondary" className={`w-full${tall}`} disabled={busy} onClick={async () => { if (await ask({ title: 'Mark as not present?', text: 'Use this only when you waited the full time and the passenger did not come. They can report a wrong mark.', confirm: 'Passenger did not come', danger: true })) run(() => advanceRideBooking(id, 'NO_SHOW'), 'Marked as no-show').then(() => stopsChanged(booking.ride_id)); }}>Passenger did not come</Button>
            : <p className="text-sm text-slate-600">If the passenger does not come, you can say so from {formatClock(b.noShowFrom)}.</p>}
        </form>
      ) : null}
      {driver && status === 'IN_PROGRESS' ? <Button className={`w-full${tall}`} busy={busy} onClick={async () => { if (await ask({ title: 'Has the passenger got off?', text: 'This ends the ride. It cannot be undone.', confirm: 'Yes, complete the ride', cancel: 'Not yet' })) run(() => advanceRideBooking(id, 'COMPLETED'), 'Ride completed'); }}>Complete ride</Button> : null}
      {!driver && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status) ? (
        <div className="rounded-2xl bg-slate-50 p-4 text-center">
          {code ? <><p className="text-sm text-slate-700">Your start code</p><p className="font-display text-4xl font-bold tabular-nums tracking-[0.2em] text-ink">{code}</p><p className="mt-1 text-sm text-slate-600">Valid for 30 minutes. Say it to the driver only after you check the number plate.</p></>
            : <p className="text-sm text-slate-700">The driver needs your start code to begin. You can get it from 2 hours before departure.</p>}
          <Button variant={code ? 'secondary' : 'dark'} busy={busy} onClick={b.getCode} className="mt-3">{code ? 'Get a new code' : 'Show start code'}</Button>
        </div>
      ) : null}
      {!driver && status === 'CONFIRMED' && now >= b.absentFrom ? <Button variant="secondary" className={`mt-3 w-full${tall}`} disabled={busy} onClick={b.absent}>The driver did not come</Button> : null}
    </>
  );
}
