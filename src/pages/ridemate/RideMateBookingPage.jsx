import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Phone, Share2, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideChat from '../../components/ridemate/RideChat';
import RidePaymentPanel from '../../components/ridemate/RidePaymentPanel';
import RideReportForm from '../../components/ridemate/RideReportForm';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import RideStatusBadge from '../../components/ridemate/RideStatusBadge';
import { AuthContext } from '../../context/AuthContext';
import {
  advanceRideBooking, cancelRideBooking, getRideBooking, getRideFlags, getRideLocation, getRideMessages, issueRideStartCode,
  markRideMessagesRead, respondRideBooking, stopRideLocation, submitRideReview, subscribeToRideBooking, updateRideLocation, verifyRideStartCode,
} from '../../services/rideBookingService';
import { ACTIVE_BOOKING, formatRideTime, isLiveBooking } from '../../utils/rideFormat';

const STALE_AFTER_SECONDS = 60;

export default function RideMateBookingPage() {
  const { bookingId } = useParams();
  const userId = useContext(AuthContext)?.user?.id;
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [flags, setFlags] = useState({});
  const [messages, setMessages] = useState([]);
  const [position, setPosition] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [startCode, setStartCode] = useState('');
  const [entered, setEntered] = useState('');
  const [reason, setReason] = useState('');
  const [closing, setClosing] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [sharing, setSharing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const watchRef = useRef(null);

  const load = useCallback(async () => {
    const { data, error: err } = await getRideBooking(bookingId);
    if (data) { setBooking(data); setError(''); } else setError(err);
  }, [bookingId]);
  const loadMessages = useCallback(async () => {
    const { data } = await getRideMessages(bookingId);
    setMessages(data);
    if (data.some((m) => m.sender_id !== userId && !m.read_at)) markRideMessagesRead(bookingId);
  }, [bookingId, userId]);

  const rideId = booking?.ride_id;
  const active = ACTIVE_BOOKING.includes(booking?.status);
  const driver = booking?.role === 'driver';

  const loadPosition = useCallback(async () => {
    if (!rideId) return;
    const { data } = await getRideLocation(rideId);
    setPosition(data);
  }, [rideId]);

  useEffect(() => {
    load();
    loadMessages();
    getRideFlags().then(setFlags);
  }, [load, loadMessages]);

  useEffect(() => {
    if (!rideId || !userId) return undefined;
    loadPosition();
    return subscribeToRideBooking({ bookingId, rideId, userId, onMessage: loadMessages, onLocation: loadPosition, onUpdate: load });
  }, [bookingId, rideId, userId, load, loadMessages, loadPosition]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);

  const stopSharing = useCallback(() => {
    if (watchRef.current == null) return;
    navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    setSharing(false);
    if (rideId) stopRideLocation(rideId);
  }, [rideId]);

  // Never keep sharing after the ride ends or the page is closed.
  useEffect(() => stopSharing, [stopSharing]);
  useEffect(() => { if (booking && !active) stopSharing(); }, [booking, active, stopSharing]);

  function startSharing() {
    if (!navigator.geolocation) { toast.error('This device does not support location sharing.'); return; }
    let last = 0;
    setSharing(true);
    watchRef.current = navigator.geolocation.watchPosition(async ({ coords }) => {
      if (Date.now() - last < 10000) return;
      last = Date.now();
      const { error: err } = await updateRideLocation(rideId, coords);
      if (err) { toast.error(err); stopSharing(); }
    }, () => { toast.error('Location permission is needed to share your position.'); stopSharing(); }, { enableHighAccuracy: true, maximumAge: 5000 });
  }

  async function run(action, success) {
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
    if (data) setStartCode(data.code);
  }

  async function checkCode(e) {
    e.preventDefault();
    const data = await run(() => verifyRideStartCode(bookingId, entered));
    if (!data) return;
    setEntered('');
    if (data.verified) toast.success('Code matched. Ride started.');
    else toast.error(data.message);
  }

  async function shareTrip() {
    const text = `I am travelling with YatraSetu RideMate. ${booking.pickup_name} to ${booking.drop_name}, ${formatRideTime(booking.departure_at)}. Vehicle: ${booking.vehicle}, ${booking.registration}. ${driver ? 'Passenger' : 'Driver'}: ${booking.other?.name}. Booking ${booking.booking_reference}.`;
    try {
      if (navigator.share) await navigator.share({ title: 'My RideMate trip', text });
      else { await navigator.clipboard.writeText(text); toast.success('Trip details copied'); }
    } catch { /* the person closed the share sheet */ }
  }

  if (!booking) {
    return (
      <RideMateLayout>
        {error ? (
          <div className="card-surface mx-auto max-w-xl p-8 text-center">
            <h1 className="text-xl font-bold text-ink">Booking unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
            <Link to="/customer/ridemate/rides" className="btn-primary mt-5">My Rides</Link>
          </div>
        ) : <div className="skeleton h-64 rounded-3xl" />}
      </RideMateLayout>
    );
  }

  const age = position ? Math.max(0, Math.round((now - new Date(position.updated_at).getTime()) / 1000)) : null;
  const live = age != null && age <= STALE_AFTER_SECONDS;
  const cancellable = ['REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED'].includes(booking.status);
  const noShowFrom = booking.arrived_at
    ? Math.max(new Date(booking.arrived_at).getTime(), new Date(booking.departure_at).getTime()) + (booking.waiting_time_minutes ?? 0) * 60000 : Infinity;

  return (
    <RideMateLayout>
      <Link to="/customer/ridemate/rides" className="text-sm font-bold text-ink hover:underline">&larr; My Rides</Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <section className="card-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm text-slate-600">{booking.booking_reference}</span>
              <RideStatusBadge status={booking.status} />
            </div>
            <h1 className="mt-3 text-xl font-bold text-ink">{booking.pickup_name} &rarr; {booking.drop_name}</h1>
            <p className="mt-1 text-sm text-slate-600">{formatRideTime(booking.departure_at)} &middot; {booking.seats} seat{booking.seats > 1 ? 's' : ''}</p>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-600">{driver ? 'Passenger' : 'Driver'}</dt><dd className="font-bold text-ink">{booking.other?.name}{booking.other?.rating ? ` · ${booking.other.rating} ★ (${booking.other.review_count})` : ''}</dd></div>
              <div><dt className="text-slate-600">Vehicle</dt><dd className="font-bold text-ink">{booking.vehicle}</dd><dd className="font-mono text-ink">{booking.registration}</dd></div>
            </dl>
            {booking.note ? <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Note: {booking.note}</p> : null}
            {booking.status_reason ? <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">Reason: {booking.status_reason}</p> : null}

            {driver && booking.status === 'REQUESTED' ? (
              <div className="mt-5 flex gap-3">
                <button type="button" disabled={busy} onClick={() => run(() => respondRideBooking(bookingId, true), 'Passenger accepted')} className="btn-primary flex-1 justify-center">Accept</button>
                <button type="button" disabled={busy} onClick={() => run(() => respondRideBooking(bookingId, false), 'Request declined')} className="btn-secondary flex-1 justify-center">Decline</button>
              </div>
            ) : null}
            {driver && booking.status === 'CONFIRMED' ? (
              <button type="button" disabled={busy} onClick={() => run(() => advanceRideBooking(bookingId, 'DRIVER_ARRIVED'), 'Passenger told')} className="btn-primary mt-5 w-full justify-center">I have arrived</button>
            ) : null}
            {driver && booking.status === 'DRIVER_ARRIVED' ? (
              <form onSubmit={checkCode} className="mt-5 space-y-3">
                <label className="block text-sm font-semibold text-ink">
                  Ask the passenger for the 6-digit start code
                  <input value={entered} onChange={(e) => setEntered(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="off" className="field-input mt-1 font-mono text-lg tracking-widest" />
                </label>
                <button type="submit" disabled={busy || entered.length !== 6} className="btn-primary w-full justify-center">Start ride</button>
                {now >= noShowFrom ? <button type="button" disabled={busy} onClick={() => run(() => advanceRideBooking(bookingId, 'NO_SHOW'), 'Marked as no-show')} className="btn-secondary w-full justify-center">Passenger did not come</button> : null}
              </form>
            ) : null}
            {driver && booking.status === 'IN_PROGRESS' ? (
              <button type="button" disabled={busy} onClick={() => run(() => advanceRideBooking(bookingId, 'COMPLETED'), 'Ride completed')} className="btn-primary mt-5 w-full justify-center">Passenger dropped safely</button>
            ) : null}

            {!driver && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(booking.status) ? (
              <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-center">
                {startCode ? (
                  <>
                    <p className="text-sm text-slate-700">Your start code</p>
                    <p className="font-mono text-3xl font-bold tracking-[0.3em] text-ink">{startCode}</p>
                    <p className="mt-1 text-xs text-slate-600">Valid for 30 minutes. Tell it to the driver only after you check the number plate.</p>
                  </>
                ) : <p className="text-sm text-slate-700">You need a start code when the driver arrives. It is available from 2 hours before departure.</p>}
                <button type="button" disabled={busy} onClick={getCode} className="btn-secondary mt-3">{startCode ? 'Get a new code' : 'Show start code'}</button>
              </div>
            ) : null}

            {cancellable ? (closing ? (
              <form onSubmit={(e) => { e.preventDefault(); run(() => cancelRideBooking(bookingId, reason), 'Booking cancelled'); setClosing(''); }} className="mt-5 space-y-3 rounded-2xl border border-rose-200 p-4">
                <label className="block text-sm font-semibold text-ink">Why are you cancelling?
                  <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="field-input mt-1" />
                </label>
                <div className="flex gap-3">
                  <button type="submit" disabled={busy || reason.trim().length < 3} className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Cancel booking</button>
                  <button type="button" onClick={() => setClosing('')} className="btn-secondary">Keep it</button>
                </div>
              </form>
            ) : <button type="button" onClick={() => setClosing('cancel')} className="mt-5 text-sm font-bold text-rose-700 hover:underline">Cancel this booking</button>) : null}
          </section>

          <RidePaymentPanel booking={booking} onPaid={load} />

          {booking.status === 'COMPLETED' ? (
            <section className="card-surface p-5">
              <h2 className="text-base font-bold text-ink">Rate {booking.other?.name}</h2>
              {booking.reviewed ? <p className="mt-2 text-sm text-slate-600">Thank you. Reviews appear when both people have rated, or after 7 days.</p> : (
                <form onSubmit={(e) => { e.preventDefault(); run(() => submitRideReview(bookingId, rating, comment), 'Review saved'); }} className="mt-3 space-y-3">
                  <div className="flex gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)} className="p-1">
                        <Star className={`h-7 w-7 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}`} />
                      </button>
                    ))}
                  </div>
                  <textarea aria-label="Comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything to add? (optional)" className="field-input" />
                  <button type="submit" disabled={busy || !rating} className="btn-primary">Save review</button>
                </form>
              )}
            </section>
          ) : null}

          {flags.chat_enabled || messages.length ? (
            <RideChat bookingId={bookingId} messages={messages} userId={userId} enabled={Boolean(flags.chat_enabled) && isLiveBooking(booking.status)} onSent={loadMessages} />
          ) : null}
        </div>

        <div className="space-y-6 lg:col-span-5">
          {active ? (
            <RideRouteMap
              pickup={{ latitude: booking.pickup_lat, longitude: booking.pickup_lon, displayName: booking.pickup_name }}
              destination={{ latitude: booking.drop_lat, longitude: booking.drop_lon, displayName: booking.drop_name }}
              vehiclePosition={position ? { latitude: position.lat, longitude: position.lon } : null}
            />
          ) : null}
          {active && flags.live_location_enabled ? (
            <section className="card-surface p-5">
              <h2 className="text-base font-bold text-ink">Vehicle location</h2>
              <p role="status" className={`mt-1 text-sm font-semibold ${live ? 'text-emerald-800' : 'text-slate-700'}`}>
                {position ? (live ? `Live · updated ${age} s ago` : `Not live · last seen ${formatRideTime(position.updated_at)}`) : 'The driver is not sharing a location.'}
              </p>
              {driver ? (
                <>
                  <button type="button" onClick={sharing ? stopSharing : startSharing} className="btn-secondary mt-3">{sharing ? 'Stop sharing' : 'Share my location'}</button>
                  <p className="mt-2 text-xs text-slate-600">Only confirmed passengers on this ride can see it. Keep this page open: sharing stops when you close it or lock the phone.</p>
                </>
              ) : null}
            </section>
          ) : null}
          <section className="card-surface p-5">
            <h2 className="text-base font-bold text-ink">Safety</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              <a href="tel:112" className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white"><Phone className="h-4 w-4" /> Call 112</a>
              <button type="button" onClick={shareTrip} className="btn-secondary"><Share2 className="h-4 w-4" /> Share trip</button>
            </div>
            <p className="mt-2 text-xs text-slate-600">In danger, call 112 first. YatraSetu does not run an emergency service.</p>
            {reporting ? <div className="mt-4"><RideReportForm bookingId={bookingId} canBlock onDone={load} /></div>
              : <button type="button" onClick={() => setReporting(true)} className="mt-3 text-sm font-bold text-rose-700 hover:underline">Report a problem</button>}
          </section>
        </div>
      </div>
    </RideMateLayout>
  );
}
