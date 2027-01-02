import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUp, CarFront, CornerUpLeft, CornerUpRight, FileText, Flag, LifeBuoy, MessageSquareText, Phone, RotateCcw, Share2, Siren, TriangleAlert, WifiOff } from 'lucide-react';
import SuccessTick from '../../components/common/SuccessTick';
import DragSheet from '../../components/ridemate/live/DragSheet';
import RideReportForm from '../../components/ridemate/RideReportForm';
import RideTripShare from '../../components/ridemate/RideTripShare';
import useLiveTrack from '../../components/ridemate/useLiveTrack';
import useRideSharing, { SHARING_PROBLEM } from '../../components/ridemate/useRideSharing';
import { BookingActions, useBooking } from '../../components/ridemate/useBooking';
import { Avatar, Button, Empty, Notice, Person, RouteLine, Sheet, Skeleton } from '../../components/ridemate/ui';
import { GOOGLE_KEY } from '../../components/ridemate/live/googleMaps';
import { getMyRideBookings } from '../../services/rideBookingService';
import { stopsChanged } from '../../services/liveSharing';
import { metersBetween } from '../../utils/rideTracking';
import { nextStep } from '../../utils/liveTrack';
import { ACTIVE_BOOKING, formatClock, formatDay, formatDuration, formatKm, formatRideTime } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { keepSignedIn } from '../../utils/sessionActivity';
import { BRAND } from '../../config/brand';
import { useDark } from '../../utils/theme';

const LiveMap = lazy(() => import('../../components/ridemate/live/LiveMap'));
const GoogleLiveMap = lazy(() => import('../../components/ridemate/live/GoogleLiveMap')); // only with a key of the owner
const RideMap = lazy(() => import('../../components/ridemate/RideMap'));
const P = '/customer/ridemate';
const ROOM = { top: 64, right: 0, bottom: 220, left: 0 };
const ago = (s) => (s < 5 ? 'now' : s < 90 ? `${s} s ago` : `${Math.round(s / 60)} min ago`);

const TURN = [[/uturn|u-turn/, RotateCcw], [/left/, CornerUpLeft], [/right/, CornerUpRight], [/arrive|destination/, Flag]];
function Instruction({ step }) {
  if (!step) return null;
  const Icon = TURN.find(([r]) => r.test(`${step.turn ?? ''} ${step.turn ? '' : step.text.toLowerCase()}`))?.[1] ?? ArrowUp;
  return (
    <div className="live-step" role="status">
      <Icon className="h-9 w-9 shrink-0" aria-hidden="true" />
      <div className="min-w-0"><p className="font-display text-2xl font-bold leading-tight tabular-nums">{step.meters < 1000 ? `${Math.max(10, Math.round(step.meters / 10) * 10)} m` : formatKm(step.meters)}</p><p className="line-clamp-2 text-sm font-medium text-slate-200">{step.text}</p></div>
    </div>
  );
}

// The sentence and the two numbers at the top of the sheet. Numbers only when they come from a real, fresh position on the road that is shown.
function headline(b, track) {
  const { booking, status, driver } = b, waiting = ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status);
  const goal = waiting ? [booking.pickup_lat, booking.pickup_lon] : [booking.drop_lat, booking.drop_lon];
  const left = track.state === 'live' || track.state === 'late' ? track.to(...goal) : null;
  const text = status === 'DRIVER_ARRIVED' ? (driver ? 'You are at the pickup' : 'Your driver is at the pickup')
    : status === 'IN_PROGRESS' ? (driver ? `To ${booking.drop_name}` : 'On the way')
      : booking.on_the_way_at ? (driver ? `To ${booking.other?.name ?? 'the passenger'}` : 'Your driver is coming') : driver ? 'Ready to go?' : 'Waiting for the driver to start';
  return { text, left: status === 'DRIVER_ARRIVED' ? null : left, place: waiting ? 'pickup' : 'drop', straight: !left && track.fix && track.state === 'live' && waiting && status !== 'DRIVER_ARRIVED' && !track.route ? metersBetween([track.fix.lat, track.fix.lon], goal) : null };
}

function Signal({ track, driver }) {
  const { state, seconds, weak, connected, off, failed } = track;
  const [tone, text] = !connected ? ['text-amber-800', 'Reconnecting…'] : state === 'none' ? ['text-slate-600', driver ? 'You are not sharing your position' : 'The driver is not sharing a position'] : state === 'live' ? ['text-emerald-800', `Live · ${ago(seconds)}`] : state === 'late' ? ['text-amber-800', `Last position ${ago(seconds)}`] : ['text-slate-700', `Not live · last seen ${ago(seconds)}`];
  return (
    <p className={`flex items-center gap-1.5 text-sm font-semibold ${tone}`} role="status">
      {connected ? <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${state === 'live' ? 'live-dot bg-emerald-600' : state === 'late' ? 'bg-amber-500' : 'bg-slate-400'}`} /> : <WifiOff className="h-4 w-4" aria-hidden="true" />}
      <span>{text}{weak && state === 'live' ? ` · exact to ${Math.round(track.fix.accuracy)} m` : ''}{off ? (failed ? ' · new route not available' : ' · finding the new route') : ''}</span>
    </p>
  );
}

const Round = ({ icon: Icon, label, count, danger, ...rest }) => {
  const body = <><span className={`relative grid h-12 w-12 place-items-center rounded-full ${danger ? 'bg-rose-700 text-white' : 'bg-slate-100 text-ink'}`}><Icon className="h-5 w-5" aria-hidden="true" />{count ? <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-action-700 px-1 text-[11px] font-bold text-white">{count}<span className="sr-only"> new</span></span> : null}</span>{label}</>;
  const cls = 'press flex min-w-0 flex-1 flex-col items-center gap-1 text-xs font-semibold text-ink';
  return rest.to ? <Link className={cls} {...rest}>{body}</Link> : <button type="button" className={cls} {...rest}>{body}</button>;
};

// The ride while it happens: the map over the whole screen, and a sheet with everything else.
export default function RideMateTripPage() {
  const { bookingId } = useParams(), go = useNavigate();
  const b = useBooking(bookingId);
  const { booking, error, flags, status, driver, active, now } = b;
  const enabled = Boolean(active && flags?.live_location_enabled);
  const track = useLiveTrack(booking?.ride_id, enabled);
  const sharing = useRideSharing(booking?.ride_id, flags?.live_location_enabled === false, bookingId);
  const [room, setRoom] = useState(ROOM);
  const [kind, setKind] = useState(GOOGLE_KEY ? 'google' : 'road'); // google, then the free road map, then the simple one: the next takes over when one cannot be shown
  const dark = useDark(); // the map is drawn again when the theme changes
  const plain = kind === 'plain', BigMap = kind === 'google' ? GoogleLiveMap : LiveMap;
  const [sheet, setSheet] = useState('');
  const [crewOf, setCrewOf] = useState(null);
  const others = useMemo(() => crewOf ?? [], [crewOf]);
  const moving = status === 'IN_PROGRESS';
  const mayMove = useCallback((r) => setRoom((o) => (JSON.stringify(o) === JSON.stringify(r) ? o : r)), []);

  // A driver sees all passengers of this ride, in the order of the road.
  const rideId = booking?.ride_id;
  useEffect(() => { if (driver && rideId) getMyRideBookings('driver').then(({ data }) => data && setCrewOf(data.filter((x) => x.ride_id === rideId && ACTIVE_BOOKING.includes(x.status) && x.status !== 'REQUESTED'))); }, [driver, rideId, booking]);
  const crew = others.map((x) => x.id).sort().join();
  const [before, setBefore] = useState('');
  useEffect(() => { if (crew && crew !== before) { if (before && !before.split(',').filter((id) => !crew.includes(id)).includes(bookingId)) stopsChanged(rideId); setBefore(crew); } }, [crew, before, bookingId, rideId]);
  const last = Boolean(booking && driver && !active && crewOf && !crewOf.length && sharing.sharing), { stop } = sharing;
  useEffect(() => { if (last) stop(); }, [last, stop]); // nobody is left in this ride
  useEffect(() => { // someone who follows the ride does not touch the phone
    if (!moving || !enabled) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') keepSignedIn(); }, 30000);
    return () => clearInterval(t);
  }, [moving, enabled]);

  const places = useMemo(() => {
    if (!booking) return [];
    const mine = [{ kind: 'pickup', lat: booking.pickup_lat, lon: booking.pickup_lon, label: `Pickup: ${booking.pickup_name}` }, { kind: 'drop', lat: booking.drop_lat, lon: booking.drop_lon, label: `Drop: ${booking.drop_name}` }];
    const more = others.filter((x) => x.id !== booking.id).flatMap((x) => [x.status !== 'IN_PROGRESS' ? { kind: 'stop', lat: x.pickup_lat, lon: x.pickup_lon, label: `Pickup of ${x.other?.name}` } : null, { kind: 'stop', lat: x.drop_lat, lon: x.drop_lon, label: `Drop of ${x.other?.name}` }].filter(Boolean));
    return [...(moving ? mine.slice(1) : mine), ...more].filter((p) => p.lat != null);
  }, [booking, others, moving]);

  const back = <Link to={booking ? `${P}/bookings/${bookingId}` : `${P}/rides`} aria-label="Back to the booking" className="live-control pointer-events-auto"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Link>;
  if (!booking) return error ? <div className="rm-page"><Empty icon={CarFront} title="Trip unavailable" text={error} action={<Button to={`${P}/rides`}>My rides</Button>} /></div> : <div className="fixed inset-0 z-[45] bg-slate-100 p-4"><Skeleton n={1} className="h-[calc(100dvh-14rem)]" /></div>;
  if (!active) {
    return (
      <div className="rm-page grid min-h-[80dvh] place-items-center text-center">
        <div className="enter w-full max-w-sm">
          {status === 'COMPLETED' ? <SuccessTick className="mx-auto h-20 w-20" /> : null}
          <h1 className="mt-4 font-display text-2xl font-bold text-ink">{status === 'COMPLETED' ? (driver ? 'Passenger dropped' : 'You have arrived') : 'This trip is over'}</h1>
          <p className="mt-1 text-slate-600">{status === 'COMPLETED' ? `${booking.drop_name}. Live location is switched off.` : 'Live location is switched off.'}</p>
          {others.length ? <Button className="mt-6 w-full" onClick={() => go(`${P}/trip/${others[0].id}`, { replace: true })}>Next: {others[0].other?.name}</Button> : null}
          <Button className="mt-3 w-full" variant={others.length ? 'secondary' : 'primary'} to={`${P}/bookings/${bookingId}`}>{status === 'COMPLETED' ? (driver ? 'See the payment' : 'Payment and review') : 'Open the booking'}</Button>
        </div>
      </div>
    );
  }

  const top = headline(b, track), opensAt = new Date(booking.departure_at).getTime() - 3600000;
  const step = driver && track.route && track.view?.along != null && !track.off && track.state === 'live' ? nextStep(track.route, track.view.along) : null;
  const problem = sharing.problem ? SHARING_PROBLEM[sharing.problem] ?? sharing.problem : sharing.gap ? `Your position was not sent for ${Math.round(sharing.gap / 60) || 1} min, because the app was in the background.` : '';
  const line = track.route?.line ?? null;
  const live = track.view && track.fix ? [{ id: 'live', type: booking.vehicle_type, label: 'Vehicle', active: true, latitude: track.view.at[0], longitude: track.view.at[1], accuracy: track.fix.accuracy, stale: track.state === 'lost' }] : [];

  return (
    <div className="fixed inset-0 z-[45] bg-slate-100">
      <h1 className="sr-only">Live trip to {booking.drop_name}</h1>
      {plain ? (
        <Suspense fallback={null}><div className="live-plain" style={{ left: room.left, bottom: room.left ? 0 : Math.max(0, room.bottom - 20) }}><RideMap label="Live map" className="h-full" line={line} vehicles={live} markers={places.map((p) => ({ kind: p.kind === 'drop' ? 'destination' : p.kind, latitude: p.lat, longitude: p.lon, label: p.label }))} /></div></Suspense>
      ) : <Suspense fallback={<div className="skeleton absolute inset-0" />}><BigMap key={dark ? 'night' : 'day'} track={track} places={places} vehicleType={booking.vehicle_type} turning={driver} room={room} onFail={() => setKind(kind === 'google' ? 'road' : 'plain')} label="Live map" /></Suspense>}

      <div className="live-top" style={{ left: room.left }}>
        {back}
        <div className="min-w-0 flex-1 space-y-2">
          <Instruction step={step} />
          {track.off ? <p role="alert" className="live-warn"><TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" /><span>{driver ? 'You are on another road.' : 'The driver took another road.'} {track.failed ? 'A new route is not available now. The grey line is the last one we knew.' : 'Finding the new route…'}</span></p> : null}
          {problem ? <p role="alert" className="live-warn"><TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" /><span>{problem}</span></p> : null}
        </div>
        <a href="tel:112" aria-label="Emergency: call 112" className="live-control pointer-events-auto !bg-rose-700 !text-white"><Siren className="h-5 w-5" aria-hidden="true" /></a>
      </div>

      <DragSheet label="Trip" onRoom={mayMove} peek={(
        <div className="px-4 pb-4 sm:px-5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="line-clamp-2 font-display text-xl font-bold leading-tight text-ink [@media(max-height:640px)]:line-clamp-1 [@media(max-height:640px)]:text-lg">{top.text}</p>
              <Signal track={track} driver={driver} />
            </div>
            {top.left ? <div className="shrink-0 text-right"><p className="font-display text-xl font-bold leading-tight tabular-nums text-ink">{formatDuration(top.left.seconds)}</p><p className="text-sm tabular-nums text-slate-600">{formatKm(top.left.meters)} · {formatClock(now + top.left.seconds * 1000)}</p></div>
              : top.straight != null ? <p className="shrink-0 text-right text-sm text-slate-600"><strong className="block font-display text-xl text-ink">{formatKm(top.straight)}</strong>straight line</p> : null}
          </div>
          {driver ? (
            <div className="mt-3 space-y-2.5">
              {others.length > 1 ? <div className="rm-scroll -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Passengers">{others.map((x) => <button key={x.id} type="button" aria-pressed={x.id === bookingId} onClick={() => go(`${P}/trip/${x.id}`, { replace: true })} className="rm-chip shrink-0">{x.other?.name}<span className="font-normal opacity-80">{x.status === 'IN_PROGRESS' ? 'on board' : 'to pick up'}</span></button>)}</div> : null}
              {enabled && !sharing.sharing ? (now >= opensAt ? <Button variant="dark" className="w-full !min-h-[52px] !text-base" onClick={sharing.start}>Share my location</Button> : <p className="text-sm text-slate-700">You can share your position from {formatRideTime(opensAt)}.</p>) : null}
              <BookingActions of={b} big />
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={booking.other?.name} className="h-12 w-12" />
              <div className="min-w-0 flex-1"><p className="truncate font-semibold text-ink">{booking.other?.name}{booking.other?.rating ? <span className="font-normal text-slate-600"> · {booking.other.rating} ★</span> : null}</p><p className="line-clamp-2 text-sm leading-snug text-slate-600">{booking.other?.verified ? <><span className="font-semibold text-emerald-700">Verified</span> · </> : null}{booking.vehicle}</p></div>
              <p className="plate shrink-0 !px-2.5 !py-1.5 !text-[15px]"><span className="sr-only">Number plate </span>{formatRegistrationNumber(booking.registration)}</p>
            </div>
          )}
        </div>
      )}>
        <div className="space-y-5 px-4 pb-6 sm:px-5">
          <div className="flex justify-between gap-2 border-t border-slate-100 pt-4">
            <Round icon={MessageSquareText} label="Chat" count={booking.unread} to={`${P}/messages?with=${bookingId}`} />
            <Round icon={Share2} label="Share trip" onClick={() => setSheet('share')} />
            <Round icon={LifeBuoy} label="Report" onClick={() => setSheet('report')} />
            <Round icon={FileText} label="Booking" to={`${P}/bookings/${bookingId}`} />
          </div>
          {driver ? null : <BookingActions of={b} big />}
          {driver ? <Person person={booking.other} note={`${booking.seats} seat${booking.seats > 1 ? 's' : ''}`} /> : null}
          <RouteLine from={booking.pickup_name} to={booking.drop_name} fromTime={formatClock(booking.departure_at)} toTime={formatClock(booking.estimated_arrival_at)} fromNote={`${formatDay(booking.departure_at)}, booking ${booking.booking_reference}`} toNote="Planned time" />
          {track.route?.reason === 'deviation' ? <Notice tone="blue">The route was calculated again, because the driver took another road.</Notice> : null}
          {driver && sharing.sharing ? <Button variant="secondary" className="w-full" onClick={sharing.stop}>Stop sharing my location</Button> : null}
          <div className="space-y-2 text-sm text-slate-600">
            {driver ? <p>Keep {BRAND} open with the screen on. A browser stops sending when you close it or lock the phone. Only your confirmed passengers see you, and the road you drove is deleted when the ride ends.</p> : <p>For your privacy no phone numbers are shown. Use the chat.</p>}
            <p>Times are without traffic. A position can be late, wrong or missing, and nobody at {BRAND} watches it. <a href="/ridemate/policies/gps-tracking" target="_blank" rel="noreferrer" className="rm-link">About tracking</a></p>
          </div>
          <Button href="tel:112" variant="danger" icon={Phone} className="w-full">Emergency: call 112</Button>
          {!moving ? <Button variant="quiet" className="w-full !text-rose-700" onClick={b.cancel}>Cancel this booking<ArrowRight className="h-4 w-4" aria-hidden="true" /></Button> : null}
        </div>
      </DragSheet>
      <Sheet open={sheet === 'share'} title="Share your trip" onClose={() => setSheet('')}><RideTripShare booking={booking} /></Sheet>
      <Sheet open={sheet === 'report'} title="Report a problem" onClose={() => setSheet('')}><RideReportForm bookingId={bookingId} canBlock onDone={b.load} /></Sheet>
    </div>
  );
}
