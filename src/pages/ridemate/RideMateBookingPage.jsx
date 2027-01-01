import SuccessTick from '../../components/common/SuccessTick';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { CarFront, Flag, MessageSquareText, Phone, Scale, Share2 } from 'lucide-react';
import RidePaymentPanel from '../../components/ridemate/RidePaymentPanel';
import RideReportForm from '../../components/ridemate/RideReportForm';
import RideReviewForm from '../../components/ridemate/RideReviewForm';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import RideTripShare from '../../components/ridemate/RideTripShare';
import RideTracking from '../../components/ridemate/RideTracking';
import { Button, Card, Empty, Notice, PageTitle, Person, RouteLine, Sheet, Skeleton, ask } from '../../components/ridemate/ui';
import { BookingActions, useBooking } from '../../components/ridemate/useBooking';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { openRideDispute, submitRideReview } from '../../services/rideBookingService';
import { consentPoints } from '../../content/ridemate/consent';
import { BOOKING_STATUS, BOOKING_STEP, VEHICLE_LABELS, formatClock, formatDay } from '../../utils/rideFormat';
import { BRAND } from '../../config/brand';

const QUESTIONABLE = ['IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER'];
const BY = { you: 'you', driver: 'the driver', passenger: 'the passenger', yatrasetu: BRAND };

export default function RideMateBookingPage() {
  const { bookingId } = useParams();
  const justSent = useLocation().state?.justSent;
  const b = useBooking(bookingId);
  const { booking, error, load, flags, timeline, now, busy, run, status, driver, active, next } = b;
  const [sheet, setSheet] = useState(''); // 'report' or 'share'

  async function dispute() {
    const details = await ask({ title: 'Ask us to check this booking', text: 'Use this when the result shown here is wrong, for example a wrong no-show. The other person is told that we are checking, not what you wrote.', input: { label: 'What happened?', long: true, min: 10, max: 2000 }, points: consentPoints('complaint'), confirm: 'Send' });
    if (details) run(() => openRideDispute(bookingId, details), 'Sent. Our team will look at it.');
  }

  const back = { to: `/customer/ridemate/rides${driver ? '?tab=requests' : ''}`, label: 'My rides' };
  if (!booking) return error ? <Empty icon={CarFront} title="Booking unavailable" text={error} action={<><Button to="/customer/ridemate/rides">My rides</Button><Button variant="secondary" onClick={load}>Try again</Button></>} /> : <Skeleton n={3} className="h-40" />;

  const { dispute: check } = booking;
  const checking = ['OPEN', 'IN_REVIEW'].includes(check?.status);
  const mayQuestion = QUESTIONABLE.includes(status) && !checking && now < new Date(booking.completed_at ?? booking.estimated_arrival_at ?? booking.departure_at).getTime() + 14 * 86400000;
  return (
    <>
      <PageTitle keep back={back} title={`${formatDay(booking.departure_at)}, ${formatClock(booking.departure_at)}`} text={`Booking ${booking.booking_reference}`} action={<RideStatusBadge status={status} />} />
      {justSent && status === 'CONFIRMED' ? <SuccessTick className="mx-auto mb-3 h-20 w-20" /> : null}
      {justSent && ['REQUESTED', 'CONFIRMED'].includes(status) ? <Notice className="mb-5" tone={status === 'CONFIRMED' ? 'green' : 'blue'} role="status" title={status === 'CONFIRMED' ? 'Your seat is confirmed' : 'Your request was sent'}>{status === 'CONFIRMED' ? 'You will find it under My trips.' : 'It is not a confirmed seat yet. We tell you here when the driver answers.'}</Notice> : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <Card>
            {status === 'COMPLETED' ? <div className="mb-4 flex items-center gap-4"><SuccessTick className="h-14 w-14 shrink-0" /><p className="font-display text-xl font-bold text-ink">Ride complete</p></div> : null}
            {next ? <p className="mb-4 font-semibold text-ink">{next}</p> : null}
            {booking.status_reason ? <Notice className="mb-4" title="Reason">{booking.status_reason}</Notice> : null}

            {checking ? <Notice className="mb-4" tone="blue" title="We are checking this booking">{check.mine ? `You asked us to look at it. Reference ${check.report_reference}.` : 'The other person does not agree with the result. You do not need to do anything now.'}</Notice> : null}
            <BookingActions of={b} />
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
          {active ? <RideTracking booking={booking} enabled={flags.live_location_enabled} /> : null}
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
              {['REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED'].includes(status) ? <Button variant="quiet" className="!text-rose-700" onClick={b.cancel}>Cancel this booking</Button> : null}
            </div>
          </Card>
        </div>
      </div>
      <Sheet open={sheet === 'report'} title="Report a problem" onClose={() => setSheet('')}><RideReportForm bookingId={bookingId} canBlock onDone={load} /></Sheet>
      <Sheet open={sheet === 'share'} title="Share your trip" onClose={() => setSheet('')}><RideTripShare booking={booking} /></Sheet>
    </>
  );
}
