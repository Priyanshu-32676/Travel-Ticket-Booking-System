import { Suspense, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, Car, Check, MapPinned, Plus, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import SuccessTick from '../../components/common/SuccessTick';
import DayPicker from '../../components/common/DayPicker';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { buzz } from '../../utils/haptics';
import { AuthContext } from '../../context/AuthContext';
import RideAudience, { useMyCommunities } from '../../components/ridemate/RideAudience';
import RideBookedEdit from '../../components/ridemate/RideBookedEdit';
import RideClosed from '../../components/ridemate/RideClosed';
import RideContributionFields from '../../components/ridemate/RideContributionFields';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideSavedRoutes from '../../components/ridemate/RideSavedRoutes';
import { useRide } from '../../components/ridemate/rideContext';
import { BackButton, Button, Card, CheckList, CheckRow, Counter, Empty, Failed, Field, Notice, PageTitle, PlacePair, RouteLine, Skeleton, Steps, ask, everyPoint } from '../../components/ridemate/ui';
import { consentPoints } from '../../content/ridemate/consent';
import { getMyRideVerification } from '../../services/rideMemberService';
import { getPayoutAccount, getRidePaymentSettings, previewRideFare, savePayoutAccount, setRideContribution, showUpiToPassengers } from '../../services/ridePaymentService';
import { changeRideDraft, computeMaxOfferableSeats, configureRide, createRide, getRideForEdit, publishRide, reopenRide, updateRide } from '../../services/rideService';
import { LUGGAGE_LABELS, formatClock, formatDuration, formatKm, isTwoWheeler, istInput, luggageCode } from '../../utils/rideFormat';
import { ITEMS } from '../../utils/rideOnboarding';
import { computeEstimatedArrivalIST, formatISTDateTime, formatRegistrationNumber, getDefaultFutureIST, isDepartureInPastIST, isSameLocation, istIso } from '../../utils/rideOffer';
import { remainingOnRoute } from '../../utils/rideTracking';

const RideRouteMap = lazy(() => import('../../components/ridemate/RideRouteMap'));

const STEPS = ['Route', 'Date and time', 'Vehicle and seats', 'Cost and preferences', 'Review'];
const NO_ROUTE = { distanceMeters: null, durationSeconds: null, routeStatus: 'idle', routeError: '', routeKey: '' };
const EXTRAS = [['ac', 'AC'], ['smoking', 'Smoking allowed'], ['pets', 'Pets allowed']];
const EMPTY_FORM = {
  pickup: null, destination: null, stops: [], journeyDate: '', departureTime: '', waitingMinutes: 10,
  vehicleId: '', occupants: 1, seats: 1, maxDetour: 0, luggage: 'Small Backpack', helmet: true, instant: false, ac: false, smoking: false, pets: false, notes: '', community: '', road: null, // the road the driver chose: { key, meters }
};

function startingForm(key, chosen) {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* an unreadable draft is ignored */ }
  const soon = getDefaultFutureIST(30);
  const form = { ...EMPTY_FORM, journeyDate: soon.date, departureTime: soon.time, ...saved };
  if (chosen.pickup) form.stops = [];
  for (const k of ['pickup', 'destination', 'journeyDate', 'departureTime']) if (chosen[k]) form[k] = chosen[k];
  return form;
}

const routeKeyOf = (points) => points.filter((p) => p?.latitude != null).map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join('|');
// An existing ride back in the form. A copy of an old ride gets the next day on which its time is still ahead.
function formFromRide(r, copy) {
  const place = (p) => ({ displayName: p.name, formattedAddress: p.address, state: p.state, latitude: p.lat, longitude: p.lon, countryCode: 'in' });
  let at = new Date(r.departure_at).getTime();
  while (copy && at < Date.now() + 30 * 60000) at += 86400000;
  const [journeyDate, departureTime] = istInput(at).split('T');
  const road = r.route_meters ? { key: routeKeyOf([r.pickup, ...r.stops, r.destination].map(place)), meters: r.route_meters } : null;
  return { road, pickup: place(r.pickup), destination: place(r.destination), stops: r.stops.map(place), journeyDate, departureTime, waitingMinutes: r.waiting_minutes, vehicleId: r.vehicle_id, occupants: r.occupants, seats: r.seats,
    maxDetour: r.max_detour, luggage: LUGGAGE_LABELS[r.luggage], helmet: r.helmet, instant: r.instant, ac: r.ac, smoking: r.smoking, pets: r.pets, notes: r.notes ?? '', community: r.community_id ?? '' };
}

function Review({ title, onEdit, rows }) {
  return (
    <section className="border-t border-slate-200 py-4 first:border-0 first:pt-0">
      <div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-[15px] font-bold text-ink">{title}</h3><button type="button" onClick={onEdit} className="more-link">Edit<span className="sr-only"> {title}</span></button></div>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-sm">
        {rows.filter(Boolean).map(([k, v, wide]) => <div key={k} className={wide ? 'col-span-2' : ''}><dt className="text-slate-500">{k}</dt><dd className="break-words font-semibold text-ink">{v}</dd></div>)}
      </dl>
    </section>
  );
}

// A fresh form for each ride that is opened, also when the page is open already.
const POINTS = consentPoints('publish');

export default function RideMateOfferPage() {
  const { state } = useLocation();
  return <OfferForm key={`${state?.rideId ?? ''}${state?.copy ?? ''}`} />;
}

function OfferForm() {
  const userId = useContext(AuthContext)?.user?.id;
  const { flags } = useRide();
  const draftKey = `ridemate_offer_draft_v2_${userId || 'anon'}`;
  const chosen = useLocation().state ?? {}; // places picked on another RideMate page
  const { rideId, copy = false } = chosen; // a ride opened for changes, or as a pattern for a new one
  const [form, setForm] = useState(() => (rideId ? EMPTY_FORM : startingForm(draftKey, chosen)));
  const [opened, setOpened] = useState({ loading: Boolean(rideId), ride: null, error: '' });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const { pickup, destination, journeyDate, departureTime, occupants, seats } = form;
  const stops = useMemo(() => form.stops.filter((s) => s?.latitude != null), [form.stops]); // an empty slot is null

  const [step, setStep] = useState(1);
  const [route, setRoute] = useState(NO_ROUTE);
  const [garage, setGarage] = useState({ loading: true, vehicles: [], error: '' });
  const [settings, setSettings] = useState({ payments_enabled: false });
  const [chosenShare, setShare] = useState(null); // null: the average
  const [quote, setQuote] = useState({ key: '', fare: null, error: '' });
  const [payout, setPayout] = useState({ upi: '', name: '' });
  const [ticked, setTicked] = useState([]);
  const [draft, setDraft] = useState({ id: null, live: false }); // the ride in the database, and whether passengers can see it
  const [saving, setSaving] = useState('');
  const [published, setPublished] = useState('');
  const [error, setError] = useState('');
  const phone = useMedia(PHONE);
  const [ask1, setAsk] = useState({ pickup: 0, destination: 0 }); // on a phone the next empty place opens by itself
  const [newStop, setNewStop] = useState(-1);
  const choose = (key, other) => (place) => { set({ [key]: place }); if (phone && place && !form[other]) setAsk((n) => ({ ...n, [other]: n[other] + 1 })); };
  const top = useRef(null);
  const wasLive = useRef(false);

  const communities = useMyCommunities();
  const openRide = useCallback(async () => {
    setOpened({ loading: true, ride: null, error: '' });
    const { data, error: failed } = await getRideForEdit(rideId);
    if (data) { setForm(formFromRide(data, copy)); if (!copy) { setDraft({ id: data.id, live: data.status === 'PUBLISHED' }); setShare((data.contribution_paise ?? 0) / 100); } }
    setOpened({ loading: false, ride: data, error: failed || '' });
  }, [rideId, copy]);
  useEffect(() => { if (rideId) openRide(); }, [rideId, openRide]);
  // What is typed survives a reload of the page. A ride opened from My trips does not replace it.
  useEffect(() => { if (!rideId) try { sessionStorage.setItem(draftKey, JSON.stringify({ ...form, stops })); } catch { /* storage is full or blocked */ } }, [draftKey, form, stops, rideId]);
  const loadGarage = useCallback(async () => {
    const { data, error: failed } = await getMyRideVerification();
    setGarage({ loading: false, vehicles: data?.vehicles ?? [], error: failed || '' });
  }, []);
  useEffect(() => {
    loadGarage();
    getRidePaymentSettings().then(setSettings);
    getPayoutAccount().then((a) => { if (a) setPayout({ upi: '', name: a.account_name, saved: a.upi_hint, shown: Boolean(a.shown_to_passengers_at), agreed: Boolean(a.shown_to_passengers_at) }); });
  }, [loadGarage]);

  const missing = (v) => v.checks.find((c) => c.required && c.status !== 'approved'); // the server decides again when publishing
  const usable = (v) => Boolean(v) && !missing(v) && v.licence_fits !== false;
  const vehicle = garage.vehicles.find((v) => v.id === form.vehicleId) ?? null;
  const capacity = Number(vehicle?.registered_seating_capacity || 0);
  const maxSeats = computeMaxOfferableSeats(vehicle, occupants);
  const twoWheeler = isTwoWheeler(vehicle?.vehicle_type);

  const routeKey = useMemo(() => routeKeyOf([pickup, ...stops, destination]), [pickup, stops, destination]);
  const onRoute = useCallback((next) => { if (!next.routeKey || next.routeKey === routeKey) setRoute(next); }, [routeKey]);
  const onPick = useCallback((road) => setForm((f) => ({ ...f, road })), []);
  const goodPlaces = Boolean(pickup?.latitude != null && destination?.latitude != null && !isSameLocation(pickup, destination));
  const routeReady = route.routeStatus === 'success' && route.routeKey === routeKey;
  const waiting = goodPlaces && !routeReady ? (route.routeStatus === 'error' ? 'Unavailable' : 'Calculating...') : '—';
  const distance = routeReady ? formatKm(route.distanceMeters) : waiting;
  const duration = routeReady ? formatDuration(route.durationSeconds) : waiting;
  const arrival = computeEstimatedArrivalIST(journeyDate, departureTime, routeReady ? route.durationSeconds : null)?.fullLabel;
  // When the car passes each stop, from the road route and its driving time.
  const stopTimes = stops.map((s) => {
    const left = routeReady ? remainingOnRoute({ lat: s.latitude, lon: s.longitude }, route) : null;
    return { name: s.displayName, time: left ? `about ${formatClock(new Date(istIso(journeyDate, departureTime)).getTime() + (route.durationSeconds - left.seconds) * 1000)}` : '' };
  });
  // The cost and the range for the share, calculated by the database whenever the route, the vehicle or the seats change.
  const states = [pickup?.state, destination?.state].filter(Boolean).join('|');
  const quoteKey = routeReady && vehicle ? [vehicle.id, vehicle.mileage, route.distanceMeters, occupants, seats, states].join('/') : '';
  const loadQuote = useCallback(async (isCurrent = () => true) => {
    if (!quoteKey) return;
    setQuote({ key: '', fare: null, error: '' });
    const { data, error: failed } = await previewRideFare({ vehicleId: form.vehicleId, distanceMeters: route.distanceMeters, occupants, seats, states: states.split('|') });
    if (isCurrent()) setQuote({ key: quoteKey, fare: data, error: failed || '' });
  }, [quoteKey, form.vehicleId, route.distanceMeters, occupants, seats, states]);
  useEffect(() => { let current = true; loadQuote(() => current); return () => { current = false; }; }, [loadQuote]);
  const fare = !quoteKey ? null : quote.key === quoteKey ? quote.fare : undefined; // undefined: on its way
  const paying = Boolean(settings.payments_enabled);
  const share = !paying ? 0 : chosenShare ?? (fare?.average_paise ?? 0) / 100;

  function go(next) {
    setError('');
    setStep(next);
    top.current?.scrollIntoView?.({ block: 'start' });
  }
  function problem(upTo) {
    if (!pickup?.latitude || !pickup.displayName) return 'Please select a valid pickup location.';
    if (!destination?.latitude || !destination.displayName) return 'Please select a valid destination location.';
    if (isSameLocation(pickup, destination)) return 'Pickup and destination must be different locations.';
    const line = [pickup, ...stops, destination];
    if (line.some((p, i) => i > 0 && isSameLocation(p, line[i - 1]))) return 'Each stop must be a different place.';
    if (upTo >= 2 && isDepartureInPastIST(journeyDate, departureTime)) return 'Departure date and time must be in the future (IST).';
    if (upTo >= 3 && !usable(vehicle)) return 'Please select an approved, eligible vehicle.';
    if (upTo >= 3 && (maxSeats < 1 || seats < 1 || seats > maxSeats)) return 'At least 1 passenger seat must be available to offer.';
    if (upTo >= 4 && paying && routeReady) {
      if (quote.error) return quote.error;
      if (fare === undefined) return 'The cost of the journey is being calculated. Please wait a moment.';
      if (fare?.needs_mileage) return 'Add the mileage of your vehicle, so that we can calculate the fuel cost.';
      if (share > 0 && share * 100 > (fare?.max_paise ?? 0)) return `The share can be at most ₹${(fare?.max_paise ?? 0) / 100}.`;
      if (share > 0 && share * 100 < fare.min_paise) return `The share is at least ₹${fare.min_paise / 100}, or 0 for a free ride.`;
      if (share > 0 && !payout.saved && (!payout.upi.trim() || !payout.name.trim())) return 'Enter your UPI ID and the name on that account, or 0 for a free ride.';
      if (share > 0 && fare.timing === 'direct' && !payout.shown) return 'Your passengers pay you directly. Confirm that they may see your UPI ID after the ride, or enter 0 for a free ride.';
    }
    return '';
  }
  function next() {
    const wrong = problem(step);
    if (wrong) setError(wrong);
    else go(step + 1);
  }

  async function save(publish) {
    const wrong = problem(4);
    if (wrong || saving) { setError(wrong); return; }
    setError('');
    setSaving(publish ? 'publish' : 'draft');
    const stop = (message) => { setSaving(''); setError(wasLive.current ? `${message} Passengers cannot see this ride until you publish it again.` : message); };
    const departureAt = istIso(journeyDate, departureTime);
    let { id } = draft;
    if (id) {
      if (draft.live) {
        const { error: e } = await reopenRide(id);
        if (e) { stop(e); return; }
        setDraft({ id, live: false });
        wasLive.current = true;
      }
      const spot = (p) => ({ name: p.displayName, address: p.formattedAddress || p.displayName, lat: p.latitude, lon: p.longitude });
      const { error: e } = await changeRideDraft(id, { pickup: spot(pickup), destination: spot(destination), vehicle_id: vehicle.id, occupants, seats, max_detour: form.maxDetour, helmet: form.helmet, departure_at: departureAt, community_id: form.community || null });
      if (e) { stop(e); return; }
    } else {
      const { data, error: e } = await createRide({ vehicleId: vehicle.id, pickup, destination, departureAt, existingOccupants: occupants, seatsOffered: seats, maxDetourMeters: form.maxDetour, communityId: form.community, helmetAvailable: form.helmet });
      if (e) { stop(e); return; }
      id = data?.ride_id;
      setDraft({ id, live: false });
    }
    if (routeReady) {
      const { error: e } = await configureRide(id, {
        stops: stops.map((s) => ({ name: s.displayName, address: s.formattedAddress, lat: s.latitude, lon: s.longitude })),
        pickup_state: pickup.state ?? null, destination_state: destination.state ?? null, luggage_allowance: luggageCode(form.luggage), waiting_time_minutes: form.waitingMinutes, notes: form.notes,
        instant_booking: form.instant, ac_available: form.ac, smoking_allowed: form.smoking, pets_allowed: form.pets,
        ...(form.road?.key === routeKey ? { route_meters: route.distanceMeters } : {}), // only a road the server fetched counts
      });
      if (e) { stop(e); return; }
      if (paying) {
        const account = share > 0 && !payout.saved ? await savePayoutAccount(payout) : { error: null };
        const consent = !account.error && share > 0 && fare.timing === 'direct' && !payout.agreed ? await showUpiToPassengers(true) : account;
        const result = consent.error ? consent : await setRideContribution(id, share);
        if (result.error) { stop(result.error); return; }
      }
    }
    if (!routeReady) {
      const { error: e } = await updateRide(id, { waitingTimeMinutes: form.waitingMinutes, notes: form.notes, options: { luggage_allowance: luggageCode(form.luggage), instant_booking: form.instant, ac_available: form.ac, smoking_allowed: form.smoking, pets_allowed: form.pets } });
      if (e) { stop(e); return; }
    }
    if (!publish) { setSaving(''); toast.success('Draft saved. Find it under My trips.'); return; }
    const { data, error: e } = await publishRide(id);
    if (e) { stop(e); return; }
    setSaving('');
    buzz('done');
    setPublished(data?.ride_reference || id.slice(0, 8).toUpperCase());
    setDraft({ id: null, live: false });
    wasLive.current = false;
    try { sessionStorage.removeItem(draftKey); } catch { /* nothing to remove */ }
  }

  async function startAgain() {
    if (!await ask({ title: 'Start again?', text: 'Everything you filled in on this page is cleared. Rides you saved or published stay as they are.', confirm: 'Clear the form', danger: true })) return;
    const soon = getDefaultFutureIST(30);
    setForm({ ...EMPTY_FORM, journeyDate: soon.date, departureTime: soon.time });
    setDraft({ id: null, live: false });
    setTicked([]);
    go(1);
  }

  if (flags && !flags.public_rides_enabled) return <RideClosed driver paused={flags.maintenance_mode ? 'maintenance' : ''} />;
  if (flags?.ride_publishing_enabled === false && !rideId) return <RideClosed driver paused="publishing" />;
  if (opened.loading) return <Skeleton n={3} className="h-44" />;
  if (rideId && !opened.ride) return <Failed message={opened.error} onRetry={openRide} />;
  const editing = Boolean(rideId && !copy);
  if (editing && opened.ride.has_passengers) return <RideBookedEdit ride={opened.ride} capacity={capacity} />;
  if (editing && !['DRAFT', 'PUBLISHED'].includes(opened.ride.status)) return <Empty icon={Car} title="This ride can no longer be changed" text="You can offer the same route again on another day." action={<Button to="/customer/ridemate/offer" state={{ rideId, copy: true }}>Offer again</Button>} />;
  if (published) {
    return (
      <Card className="mx-auto max-w-xl text-center">
        <SuccessTick className="mx-auto mt-4 h-20 w-20" />
        <h1 className="rm-h1 mt-4">{editing ? 'Changes published' : 'Ride published'}</h1>
        <p className="mt-1 text-slate-700">{formatISTDateTime(journeyDate, departureTime)}. Reference <strong className="text-ink">{published}</strong></p>
        <RouteLine from={pickup?.displayName} to={destination?.displayName} className="mx-auto mt-5 max-w-sm text-left" />
        <p className="mx-auto mt-5 max-w-sm text-sm text-slate-600">We tell you when a passenger asks for a seat. You can repeat this ride, change its time or cancel it under My trips.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3 pb-2">
          <Button to="/customer/ridemate/rides?tab=offered">My trips</Button>
          {editing ? null : <Button variant="secondary" onClick={() => { setPublished(''); setForm({ ...form, pickup: null, destination: null, stops: [] }); setTicked([]); go(1); }}>Publish another ride</Button>}
        </div>
      </Card>
    );
  }

  const started = !editing && Boolean(form.pickup || form.destination);
  return (
    <div ref={top} className="form-page scroll-mt-20">
      <PageTitle back={editing ? { to: '/customer/ridemate/rides?tab=offered', label: 'Rides I offer' } : null} title={editing ? 'Change your ride' : 'Publish a ride'} text={editing ? `Ride ${opened.ride.ride_reference}${opened.ride.status === 'PUBLISHED' ? '. It stays in the search until you save.' : ''}` : copy ? 'Copied from an earlier ride. Check the date, then publish.' : 'For a trip you are already making. Passengers share the cost: it is no income.'} className={step > 1 ? 'max-md:hidden' : ''} action={started ? <Button variant="quiet" small className="max-md:hidden" onClick={startAgain}>Start again</Button> : null} />
      <Steps steps={STEPS} current={step} onGo={go} />
      <div className="form-grid grid grid-cols-1 items-start gap-4 lg:gap-5 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
        <Card key={step} className="step-in space-y-5 lg:col-span-7">
          {step === 1 ? (
            <>
              <h2 className="rm-h2">Plan your route</h2>
              <PlacePair plain={!phone} onSwap={() => set({ pickup: destination, destination: pickup, stops: [...form.stops].reverse() })}>
                <RideLocationSelector bare={phone} ask={ask1.pickup} value={pickup} onChange={choose('pickup', 'destination')} placeholder="Where do you start?" ariaLabel="Pickup location" />
                {form.stops.map((s, i) => (
                  <div key={i} className="flex items-start">
                    <div className="min-w-0 flex-1"><RideLocationSelector bare={phone} ask={newStop === i && phone ? 1 : 0} value={s} onChange={(v) => set({ stops: form.stops.map((x, n) => (n === i ? v : x)) })} placeholder={`Stop ${i + 1}`} ariaLabel={`Stop ${i + 1}`} kind="stop" /></div>
                    {i > 0 ? <button type="button" aria-label={`Move up stop ${i + 1}`} onClick={() => set({ stops: form.stops.map((x, n) => (n === i ? form.stops[i - 1] : n === i - 1 ? s : x)) })} className="top-button text-slate-500"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button> : null}
                    <button type="button" aria-label={`Remove stop ${i + 1}`} onClick={() => { setNewStop(-1); set({ stops: form.stops.filter((_, n) => n !== i) }); }} className="top-button text-slate-500"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                ))}
                <RideLocationSelector bare={phone} ask={ask1.destination} value={destination} onChange={choose('destination', 'pickup')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
              </PlacePair>
              <div className="flex flex-wrap items-center gap-2">
                {form.stops.length < 3 ? <button type="button" className="rm-chip press" onClick={() => { setNewStop(form.stops.length); set({ stops: [...form.stops, null] }); }}><Plus className="h-4 w-4" aria-hidden="true" />Add a stop on the way</button> : null}
                {started ? <button type="button" className="rm-chip press md:hidden" onClick={startAgain}><RotateCcw className="h-4 w-4" aria-hidden="true" />Start again</button> : null}
                <RideSavedRoutes signedIn={Boolean(userId)} onPick={(r) => set({ pickup: r.from, destination: r.to, stops: [] })} />
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <h2 className="rm-h2">Schedule your journey</h2>
              <DayPicker value={journeyDate} min={getDefaultFutureIST(0).date} onChange={(d) => set({ journeyDate: d })} />
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                <label className="flex min-h-[64px] items-center justify-between gap-4 text-[15px] font-bold text-ink"><span>Departure time<span className="block text-sm font-normal text-slate-500">Indian time (IST)</span></span><input type="time" value={departureTime} onChange={(e) => set({ departureTime: e.target.value })} className="rm-input !w-40 !text-base font-bold" /></label>
                <label className="flex min-h-[64px] items-center justify-between gap-4 text-[15px] font-bold text-ink"><span>Waiting time<span className="block text-sm font-normal text-slate-500">For a passenger who is late</span></span>
                  <select value={form.waitingMinutes} onChange={(e) => set({ waitingMinutes: Number(e.target.value) })} className="rm-input !w-40 shrink-0">{[0, 5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m ? `${m} minutes` : 'I cannot wait'}</option>)}</select></label>
              </div>
              {arrival ? <p className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700">You should arrive about <strong className="text-ink">{arrival}</strong>.</p> : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2 className="rm-h2">Select vehicle &amp; seats</h2>
              {garage.loading ? <Skeleton n={2} /> : garage.error ? <Failed message={garage.error} onRetry={loadGarage} /> : !garage.vehicles.length ? (
                <Empty icon={Car} title="Add your vehicle first" text="We check its papers and photos before you can offer a ride." action={<Button to="/customer/ridemate/vehicles/new" icon={Plus}>Add a vehicle</Button>} className="border-dashed shadow-none" />
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {garage.vehicles.map((v) => {
                    const on = v.id === form.vehicleId;
                    const gap = missing(v);
                    const state = v.licence_fits === false ? { label: 'Not on your licence', tone: 'red' } : !gap ? { label: 'Verified', tone: 'green' } : gap.status === 'expired' ? { label: `Expired ${ITEMS[gap.item].label}`, tone: 'red' } : { label: 'Not verified yet', tone: 'amber' };
                    return (
                      <button key={v.id} type="button" aria-pressed={on} disabled={!usable(v)} onClick={() => { set({ vehicleId: v.id, occupants: 1, seats: Math.min(1, computeMaxOfferableSeats(v, 1)) }); setError(''); }} className="pick-card">
                        <span className="pick-card-art"><VehicleCardArtwork type={v.vehicle_type} className="h-9 w-auto" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate font-bold text-ink">{v.manufacturer} {v.model}</span>
                          <span className="block truncate text-sm text-slate-600">{formatRegistrationNumber(v.registration_number)} &middot; {v.vehicle_colour}</span>
                          {on ? null : <span className={`mt-0.5 block text-xs font-bold ${state.tone === 'green' ? 'text-emerald-700' : state.tone === 'red' ? 'text-rose-700' : 'text-amber-800'}`}>{state.label}</span>}</span>
                        <span aria-hidden="true" className="pick-card-mark"><Check className="h-3.5 w-3.5" /></span>
                      </button>
                    );
                  })}
                </div>
              )}
              {garage.vehicles.length ? <Link to="/customer/ridemate/vehicles/new" className="rm-link inline-flex min-h-[40px] items-center gap-1.5 text-sm"><Plus className="h-4 w-4" aria-hidden="true" />Add another vehicle</Link> : null}
              {vehicle ? (
                <div className="space-y-4 border-t border-slate-100 pt-4">
                  <Counter label="People already travelling" text="Count yourself." name="occupants" value={occupants} max={Math.max(1, capacity - 1)}
                    onChange={(n) => set({ occupants: n, seats: Math.max(1, Math.min(seats, computeMaxOfferableSeats(vehicle, n))) })} />
                  <Counter label="Seats you offer" name="seats offered" value={seats} max={maxSeats} onChange={(n) => set({ seats: n })} />
                  <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
                    <span><span>Total registered capacity:</span> <strong className="text-ink">{capacity}</strong></span>
                    <span><span>Available passenger seats:</span> <strong className="text-ink">{Math.max(0, capacity - occupants)}</strong></span>
                  </p>
                </div>
              ) : null}
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2 className="rm-h2">Cost and ride preferences</h2>
              {settings.payments_enabled && settings.payment_mode === 'test' ? <Notice title="Sandbox: this is a payment test">If you ask for a share, only testers can see and book this ride, and no real money moves.</Notice> : null}
              {settings.free_for_now ? <Notice title="This ride is free for passengers">You cannot ask for a share of the fuel cost yet. Payments are being tested and open later. You can see the calculation here.</Notice> : null}
              {vehicle ? <RideContributionFields key={vehicle.id} vehicle={vehicle} fare={fare} error={quote.error} onRetry={() => loadQuote()} onMileage={loadGarage} open={paying} value={share} onChange={setShare} payout={payout} onPayoutChange={setPayout} /> : null}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Luggage per passenger"><select value={form.luggage} onChange={(e) => set({ luggage: e.target.value })} className="rm-input">{Object.values(LUGGAGE_LABELS).map((l) => <option key={l}>{l}</option>)}</select></Field>
                <Field label="Longest detour"><select value={form.maxDetour} onChange={(e) => set({ maxDetour: Number(e.target.value) })} className="rm-input">{[0, 1000, 2000, 5000].map((m) => <option key={m} value={m}>{m ? `Up to ${m / 1000} km` : 'No detour'}</option>)}</select></Field>
              </div>
              <div className="grid gap-3">
                <CheckRow checked={form.instant} onChange={(v) => set({ instant: v })} label="Confirm passengers without asking me" text="Anyone on your route who books gets a seat at once." />
                {twoWheeler ? <CheckRow checked={form.helmet} onChange={(v) => set({ helmet: v })} label="I bring a spare helmet" text="A passenger on a bike or scooter must wear one." /> : null}
              </div>
              <div role="group" aria-label="In the vehicle" className="flex flex-wrap gap-2">
                {EXTRAS.filter(([k]) => k !== 'ac' || !twoWheeler).map(([k, label]) => <button key={k} type="button" aria-pressed={form[k]} onClick={() => set({ [k]: !form[k] })} className="rm-chip">{label}</button>)}
              </div>
              <RideAudience communities={communities} value={form.community} onChange={(community) => set({ community })} label="Who can see this ride" />
              <Field label="Notes for passengers" hint="Do not write your phone number. You can chat here after a booking is confirmed."><textarea rows={3} maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className="rm-input" placeholder="Pickup landmark or timing" /></Field>
            </>
          ) : null}

          {step === 5 ? (
            <>
              <h2 className="rm-h2">Review &amp; publish ride</h2>
              <div>
              <Review title="Route" onEdit={() => go(1)} rows={[['Pickup', pickup?.displayName || 'Not set'], ['Destination', destination?.displayName || 'Not set'], stops.length ? ['Stops', stopTimes.map((s) => (s.time ? `${s.name} (${s.time})` : s.name)).join(', '), true] : null, ['Distance', distance], ['Duration', duration]]} />
              <Review title="Schedule" onEdit={() => go(2)} rows={[['Departure', formatISTDateTime(journeyDate, departureTime)], ['Estimated arrival', arrival || 'Shown when the route is ready'], ['Waiting time', form.waitingMinutes ? `${form.waitingMinutes} minutes` : 'None']]} />
              <Review title="Vehicle" onEdit={() => go(3)} rows={vehicle ? [['Vehicle', `${vehicle.vehicle_colour} ${vehicle.manufacturer} ${vehicle.model}`], ['Registration', formatRegistrationNumber(vehicle.registration_number)], ['Seats offered', `${seats} of ${Math.max(0, capacity - occupants)} free`]] : [['Vehicle', 'Not chosen']]} />
              <Review title="Preferences" onEdit={() => go(4)} rows={[['Booking', form.instant ? 'Confirmed at once' : 'You accept each passenger'], ['Luggage', form.luggage], ['Detour', form.maxDetour ? `Up to ${form.maxDetour / 1000} km` : 'No detour'],
                twoWheeler ? ['Helmet', form.helmet ? 'You bring one' : 'Passenger brings one'] : null, ['In the vehicle', EXTRAS.filter(([k]) => form[k]).map(([, l]) => l).join(', ') || 'Nothing added'],
                paying ? ['Fuel share', share ? `₹${share} per seat at most, toll extra` : 'Free'] : null, form.community ? ['Who can see it', `Only ${communities.find((c) => c.id === form.community)?.name ?? 'your community'}`] : null, form.notes ? ['Notes', form.notes, true] : null]} />
              </div>
              {route.routeStatus === 'error' ? <Notice tone="amber" title="The road route is not ready">You can save a draft now. Use Try again on the map before you publish.</Notice> : null}
              <CheckList points={POINTS} ticked={ticked} onChange={setTicked} label="Before you publish" />
            </>
          ) : null}

          {error ? <Notice tone="red" role="alert">{error}</Notice> : null}

        </Card>

        <aside aria-label="Your ride so far" className={`space-y-3 lg:sticky lg:top-36 lg:col-span-5 lg:row-span-2 ${[1, 5].includes(step) ? '' : 'max-lg:hidden'}`}>
          {goodPlaces ? (
            <Suspense fallback={<Skeleton n={1} className="h-56" />}>
              <RideRouteMap pickup={pickup} destination={destination} stops={stops} onRouteStateChange={onRoute} summary={false} near={form.road?.key === routeKey ? form.road.meters : null} onPick={onPick} className="h-52 sm:h-72" />
            </Suspense>
          ) : <p className="flex items-center gap-3 rounded-2xl bg-slate-100 p-4 text-sm text-slate-600"><MapPinned className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />Your road, its length and the time appear here when both places are known.</p>}
          {goodPlaces ? (
            <Card className="max-lg:!p-3.5">
              {route.routeStatus === 'error' ? null : <p className="text-sm text-slate-600 lg:mb-4">{routeReady ? <><strong className="text-base text-ink">{distance}</strong> by road, about <strong className="text-base text-ink">{duration}</strong></> : 'Finding the road route…'}</p>}
              <div className="max-lg:hidden">
              <RouteLine from={pickup?.displayName} to={destination?.displayName} stops={stopTimes} />
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-sm">
                {[['Departure', formatISTDateTime(journeyDate, departureTime)], ['Arrival', arrival || '—'], ['Vehicle', vehicle ? `${vehicle.manufacturer} ${vehicle.model}` : 'Not chosen'], ['Seats', vehicle ? seats : '—']].map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}
              </dl>
              </div>
            </Card>
          ) : null}
        </aside>
          <div className="action-bar lg:col-span-7 lg:!mt-0">
            {step > 1 ? <BackButton onClick={() => go(step - 1)} /> : null}
            {step < 5 ? <Button className="flex-1 sm:min-w-[240px] sm:flex-none" onClick={next}>{['Continue to schedule', 'Continue to vehicle', 'Continue to preferences', 'Review & publish'][step - 1]}</Button> : (
              <>
                {draft.live ? null : <Button variant="secondary" busy={saving === 'draft'} disabled={Boolean(saving)} onClick={() => save(false)}>Save as draft</Button>}
                <Button className="flex-1 sm:min-w-[240px] sm:flex-none" busy={saving === 'publish'} disabled={!routeReady || !everyPoint(POINTS, ticked) || Boolean(saving) || Boolean(problem(4))} onClick={() => save(true)}>{saving === 'publish' ? 'Publishing…' : draft.live ? 'Save and publish' : 'Publish ride'}</Button>
              </>
            )}
          </div>
      </div>
    </div>
  );
}
