import SuccessTick from '../../components/common/SuccessTick';
import { useCallback, useContext, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { CarFront, Flag, MessageSquareText, Navigation, Phone, Scale, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import RidePaymentPanel from '../../components/ridemate/RidePaymentPanel';
import RideReportForm from '../../components/ridemate/RideReportForm';
import RideReviewForm from '../../components/ridemate/RideReviewForm';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import RideTripShare from '../../components/ridemate/RideTripShare';
import RideTracking from '../../components/ridemate/RideTracking';
import { Button, Card, Empty, Field, Notice, PageTitle, Person, RouteLine, Sheet, Skeleton, ask } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import {
  advanceRideBooking, cancelRideBooking, getRideBooking, getRideFlags, getRideLocation, getRideTimeline, issueRideStartCode, openRideDispute,
  respondRideBooking, submitRideReview, subscribeToRideBooking, verifyRideStartCode,
} from '../../services/rideBookingService';
import { reportDriverAbsent } from '../../services/rideNoticeService';
import { consentPoints } from '../../content/ridemate/consent';
import { ACTIVE_BOOKING, BOOKING_STATUS, BOOKING_STEP, VEHICLE_LABELS, formatClock, formatDay } from '../../utils/rideFormat';
import { BRAND } from '../../config/brand';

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
const QUESTIONABLE = ['IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER'];
const BY = { you: 'you', driver: 'the driver', passenger: 'the passenger', yatrasetu: BRAND };

export default function RideMateBookingPage() {
  const { bookingId } = useParams();
  const justSent = useLocation().state?.justSent;
  const userId = useContext(AuthContext)?.user?.id;
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [flags, setFlags] = useState({});
  const [timeline, setTimeline] = useState([]);
  const [position, setPosition] = useState(null);
  const [connected, setConnected] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [entered, setEntered] = useState('');
  const [sheet, setSheet] = useState(''); // 'report' or 'share'

  const load = useCallback(async () => {
    const [{ data, error: err }, history] = await Promise.all([getRideBooking(bookingId), getRideTimeline(bookingId)]);
    if (data) { setBooking(data); setError(''); } else setError(err);
    setTimeline(history?.data ?? []);
  }, [bookingId]);
  const rideId = booking?.ride_id;
  const active = ACTIVE_BOOKING.includes(booking?.status);
  const driver = booking?.role === 'driver';
  const loadPosition = useCallback(async () => { if (rideId) setPosition((await getRideLocation(rideId)).data); }, [rideId]);

  useEffect(() => { load(); getRideFlags().then(setFlags); }, [load]);
  useEffect(() => {
    if (!rideId || !userId) return undefined;
    loadPosition();
    return subscribeToRideBooking({ bookingId, rideId, userId, onMessage: load, onLocation: loadPosition, onUpdate: load, onState: setConnected });
  }, [bookingId, rideId, userId, load, loadPosition]);
  useEffect(() => { // catch up after a lost connection, and ask by hand while it is down
    const again = () => { load(); loadPosition(); };
    const seen = () => { if (document.visibilityState === 'visible') again(); };
    const t = setInterval(() => { setNow(Date.now()); if (!connected) again(); }, 15000);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', again);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); window.removeEventListener('online', again); };
  }, [connected, load, loadPosition]);

  async function run(action, success) {
    if (busy) return null;
    setBusy(true);
    const { data, error: err } = await action();
    setBusy(false);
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
    if (reason) run(() => cancelRideBooking(bookingId, reason), 'Booking cancelled');
  }
  async function decline() {
    if (await ask({ title: 'Decline this passenger?', text: 'They are told that the seat is not available.', confirm: 'Decline', danger: true })) run(() => respondRideBooking(bookingId, false), 'Request declined');
  }
  async function absent() {
    if (await ask({ title: 'Did the driver not come?', text: 'This closes the booking, and you pay nothing. Our team looks at it, and the driver can say what happened. Try the chat first if the driver may only be late.', confirm: 'The driver did not come', cancel: 'Wait longer', danger: true })) run(() => reportDriverAbsent(bookingId), 'Booking closed. Our team will look at it.');
  }
  async function dispute() {
    const details = await ask({ title: 'Ask us to check this booking', text: 'Use this when the result shown here is wrong, for example a wrong no-show. The other person is told that we are checking, not what you wrote.', input: { label: 'What happened?', long: true, min: 10, max: 2000 }, points: consentPoints('complaint'), confirm: 'Send' });
    if (details) run(() => openRideDispute(bookingId, details), 'Sent. Our team will look at it.');
  }

  const back = { to: `/customer/ridemate/rides${driver ? '?tab=requests' : ''}`, label: 'My rides' };
  if (!booking) return error ? <Empty icon={CarFront} title="Booking unavailable" text={error} action={<><Button to="/customer/ridemate/rides">My rides</Button><Button variant="secondary" onClick={load}>Try again</Button></>} /> : <Skeleton n={3} className="h-40" />;

  const { status } = booking;
  const noShowFrom = booking.arrived_at ? Math.max(new Date(booking.arrived_at).getTime(), new Date(booking.departure_at).getTime()) + (booking.waiting_time_minutes ?? 0) * 60000 : Infinity;
  const onTheWay = status === 'CONFIRMED' && booking.on_the_way_at;
  const next = onTheWay ? (driver ? 'The passenger knows that you are on the way. Tap I have arrived when you are at the pickup.' : `The driver is on the way since ${formatClock(booking.on_the_way_at)}. Be ready at the pickup.`) : WHAT_NEXT[booking.role]?.[status];
  const maySetOff = driver && status === 'CONFIRMED' && !onTheWay && now >= new Date(booking.departure_at).getTime() - 3 * 3600000;
  const absentFrom = new Date(booking.departure_at).getTime() + Math.max(15, booking.waiting_time_minutes ?? 0) * 60000;
  const { dispute: check } = booking;
  const checking = ['OPEN', 'IN_REVIEW'].includes(check?.status);
  const mayQuestion = QUESTIONABLE.includes(status) && !checking && now < new Date(booking.completed_at ?? booking.estimated_arrival_at ?? booking.departure_at).getTime() + 14 * 86400000;
  return (
    <>
      <PageTitle back={back} title={`${formatDay(booking.departure_at)}, ${formatClock(booking.departure_at)}`} text={`Booking ${booking.booking_reference}`} action={<RideStatusBadge status={status} />} />
      {justSent && ['REQUESTED', 'CONFIRMED'].includes(status) ? <Notice className="mb-5" tone={status === 'CONFIRMED' ? 'green' : 'blue'} role="status" title={status === 'CONFIRMED' ? 'Your seat is confirmed' : 'Your request was sent'}>{status === 'CONFIRMED' ? 'You will find it under My rides.' : 'It is not a confirmed seat yet. We tell you here when the driver answers.'}</Notice> : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <Card>
            {status === 'COMPLETED' ? <div className="mb-4 flex items-center gap-4"><SuccessTick className="h-14 w-14 shrink-0" /><p className="font-display text-xl font-bold text-ink">Ride complete</p></div> : null}
            {next ? <p className="mb-4 font-semibold text-ink">{next}</p> : null}
            {booking.status_reason ? <Notice className="mb-4" title="Reason">{booking.status_reason}</Notice> : null}

            {driver && status === 'REQUESTED' ? <div className="flex gap-3"><Button className="flex-1" busy={busy} onClick={() => run(() => respondRideBooking(bookingId, true), 'Passenger accepted')}>Accept</Button><Button variant="secondary" className="flex-1" disabled={busy} onClick={decline}>Decline</Button></div> : null}
            {checking ? <Notice className="mb-4" tone="blue" title="We are checking this booking">{check.mine ? `You asked us to look at it. Reference ${check.report_reference}.` : 'The other person does not agree with the result. You do not need to do anything now.'}</Notice> : null}
            {maySetOff ? <Button className="mb-3 w-full" icon={Navigation} busy={busy} onClick={() => run(() => advanceRideBooking(bookingId, 'DRIVER_ARRIVING'), 'Passenger told')}>I am on the way</Button> : null}
            {driver && status === 'CONFIRMED' ? <Button variant={maySetOff ? 'secondary' : 'primary'} className="w-full" busy={busy} onClick={() => run(() => advanceRideBooking(bookingId, 'DRIVER_ARRIVED'), 'Passenger told')}>I have arrived</Button> : null}
            {driver && status === 'DRIVER_ARRIVED' ? (
              <form onSubmit={checkCode} className="space-y-3">
                <Field label="6-digit start code"><input value={entered} onChange={(e) => setEntered(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="off" enterKeyHint="go" className="rm-input text-center !text-2xl font-bold tracking-[0.4em]" /></Field>
                <Button type="submit" className="w-full" busy={busy} disabled={entered.length !== 6}>Start ride</Button>
                {now >= noShowFrom ? <Button variant="secondary" className="w-full" disabled={busy} onClick={async () => { if (await ask({ title: 'Mark as not present?', text: 'Use this only when you waited the full time and the passenger did not come. They can report a wrong mark.', confirm: 'Passenger did not come', danger: true })) run(() => advanceRideBooking(bookingId, 'NO_SHOW'), 'Marked as no-show'); }}>Passenger did not come</Button>
                  : <p className="text-sm text-slate-600">If the passenger does not come, you can say so from {formatClock(noShowFrom)}.</p>}
              </form>
            ) : null}
            {driver && status === 'IN_PROGRESS' ? <Button className="w-full" busy={busy} onClick={async () => { if (await ask({ title: 'Has the passenger got off?', text: 'This ends the ride. It cannot be undone.', confirm: 'Yes, complete the ride', cancel: 'Not yet' })) run(() => advanceRideBooking(bookingId, 'COMPLETED'), 'Ride completed'); }}>Complete ride</Button> : null}

            {!driver && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status) ? (
              <div className="rounded-2xl bg-slate-50 p-4 text-center">
                {code ? <><p className="text-sm text-slate-700">Your start code</p><p className="font-display text-4xl font-bold tabular-nums tracking-[0.2em] text-ink">{code}</p><p className="mt-1 text-sm text-slate-600">Valid for 30 minutes. Say it to the driver only after you check the number plate.</p></>
                  : <p className="text-sm text-slate-700">The driver needs your start code to begin. You can get it from 2 hours before departure.</p>}
                <Button variant={code ? 'secondary' : 'dark'} busy={busy} onClick={getCode} className="mt-3">{code ? 'Get a new code' : 'Show start code'}</Button>
              </div>
            ) : null}

            {!driver && status === 'CONFIRMED' && now >= absentFrom ? <Button variant="secondary" className="mt-3 w-full" disabled={busy} onClick={absent}>The driver did not come</Button> : null}
            {active || flags.chat_enabled ? (
              <div className="mt-4 grid grid-cols-2 gap-3 first:mt-0">
                <Button variant="secondary" icon={MessageSquareText} to={`/customer/ridemate/messages?with=${bookingId}`} className="!px-3">Chat{booking.unread ? <span className="rounded-full bg-action-700 px-1.5 text-xs text-white">{booking.unread}<span className="sr-only"> new</span></span> : null}</Button>
                {active ? <Button variant="secondary" icon={Share2} onClick={() => setSheet('share')} className="!px-3">Share trip</Button> : null}
              </div>
            ) : null}
          </Card>

          <Card title={driver ? 'Passenger' : 'Driver'}>
            <Person person={booking.other} />
            {booking.note ? <blockquote className="mt-3 rounded-2xl bg-slate-50 p-3.5 text-sm text-slate-700">{booking.note}</blockquote> : null}
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-sm">
              <div><dt className="text-slate-600">{VEHICLE_LABELS[booking.vehicle_type] ?? 'Vehicle'}</dt><dd className="font-semibold text-ink">{booking.vehicle}</dd></div>
              <div><dt className="text-slate-600">Number plate</dt><dd className="font-bold tracking-wide text-ink">{formatRegistrationNumber(booking.registration)}</dd></div>
            </dl>
          </Card>

          <RidePaymentPanel booking={booking} onPaid={load} />
          {status === 'COMPLETED' ? <RideReviewForm booking={booking} busy={busy} onSave={(rating, comment) => run(() => submitRideReview(bookingId, rating, comment), 'Review saved')} /> : null}
        </div>

        <div className="space-y-5 lg:col-span-7">
          {active ? <RideTracking booking={booking} position={position} enabled={Boolean(flags.live_location_enabled)} connected={connected} /> : null}
          <Card title="Trip">
            <RouteLine from={booking.pickup_name} to={booking.drop_name} fromTime={formatClock(booking.departure_at)} toTime={formatClock(booking.estimated_arrival_at)} fromNote="Ride leaves its start at this time" />
            <p className="mt-4 text-sm text-slate-700">{booking.seats} seat{booking.seats > 1 ? 's' : ''}. The driver waits up to {booking.waiting_time_minutes ?? 0} minutes at the pickup.</p>
            {timeline.length ? (
              <ol aria-label="What happened" className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
                {timeline.map((t) => <li key={`${t.status}${t.at}`} className="flex justify-between gap-4"><span><strong className="font-semibold text-ink">{BOOKING_STEP[t.status] ?? BOOKING_STATUS[t.status]?.label ?? t.status}</strong> <span className="text-slate-600">by {BY[t.by] ?? BRAND}</span></span><span className="shrink-0 text-slate-600">{formatDay(t.at)}, {formatClock(t.at)}</span></li>)}
              </ol>
            ) : null}
          </Card>
          <Card title="Safety" text={`In danger, call 112 first. ${BRAND} does not run an emergency service.`}>
            <div className="flex flex-wrap gap-3">
              <Button href="tel:112" variant="danger" icon={Phone}>Call 112</Button>
              <Button variant="secondary" icon={Flag} onClick={() => setSheet('report')}>Report a problem</Button>
              {mayQuestion ? <Button variant="secondary" icon={Scale} onClick={dispute}>This result is wrong</Button> : null}
              {['REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED'].includes(status) ? <Button variant="quiet" className="!text-rose-700" onClick={cancel}>Cancel this booking</Button> : null}
            </div>
          </Card>
        </div>
      </div>
      <Sheet open={sheet === 'report'} title="Report a problem" onClose={() => setSheet('')}><RideReportForm bookingId={bookingId} canBlock onDone={load} /></Sheet>
      <Sheet open={sheet === 'share'} title="Share your trip" onClose={() => setSheet('')}><RideTripShare booking={booking} /></Sheet>
    </>
  );
}
