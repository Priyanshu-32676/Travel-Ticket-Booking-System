import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import RideContributionFields from '../../components/ridemate/RideContributionFields';
import { DEV_PREVIEW_DATA, isDevPreviewActive } from '../../services/rideDevPreview';
import { getMyRideVehicles, TWO_WHEELER_TYPES } from '../../services/rideVehicleService';
import { cancelRide, computeMaxOfferableSeats, configureRide, createRide, publishRide, updateRide } from '../../services/rideService';
import { getPayoutAccount, getRidePaymentSettings, maxContributionRupees, savePayoutAccount, setRideContribution } from '../../services/ridePaymentService';
import { LUGGAGE_LABELS, luggageCode } from '../../utils/rideFormat';
import { AuthContext } from '../../context/AuthContext';

const STEPS = ['01 Route', '02 Schedule', '03 Vehicle & Seats', '04 Preferences', '05 Review'];
const DRAFT_STORAGE_PREFIX = 'ridemate_offer_draft_v1';

const VISIBILITY_LABELS = {
  PUBLIC: 'Public (All verified members)',
  COLLEGE_ONLY: 'College Only (Verified campus peers)',
};

const LUGGAGE_OPTIONS = Object.values(LUGGAGE_LABELS);

export function getDefaultFutureIST(offsetMinutes = 30, nowMs = Date.now()) {
  const target = new Date(nowMs + offsetMinutes * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

export function isDepartureInPastIST(dateStr, timeStr, nowMs = Date.now()) {
  if (!dateStr || !timeStr) return true;
  const depMs = new Date(`${dateStr}T${timeStr}:00+05:30`).getTime();
  if (Number.isNaN(depMs)) return true;
  return depMs <= nowMs;
}

export function formatISTDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return 'Not set';
  const d = new Date(`${dateStr}T${timeStr}:00+05:30`);
  if (Number.isNaN(d.getTime())) return 'Not set';
  const datePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart}, ${timePart} IST`;
}

export function computeEstimatedArrivalIST(dateStr, timeStr, durationSeconds) {
  if (!dateStr || !timeStr || !durationSeconds) return null;
  const depMs = new Date(`${dateStr}T${timeStr}:00+05:30`).getTime();
  if (Number.isNaN(depMs)) return null;
  const arr = new Date(depMs + durationSeconds * 1000);
  const arrDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(arr);
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(arr);
  return {
    isNextDay: arrDate !== dateStr,
    fullLabel: `${formatted} IST${arrDate !== dateStr ? ' (Next day)' : ''}`,
  };
}

export function formatRegistrationNumber(reg) {
  if (!reg) return '';
  const clean = String(reg).replace(/\s+/g, '').toUpperCase();
  const match = clean.match(/^([A-Z]{2})(\d{2})([A-Z]{1,3})(\d{1,4})$/);
  if (!match) return clean;
  return `${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
}

export function isVehicleInsuranceExpired(vehicle, nowMs = Date.now()) {
  if (!vehicle?.insurance_expires_at) return false;
  const expMs = new Date(`${vehicle.insurance_expires_at}T23:59:59+05:30`).getTime();
  return !Number.isNaN(expMs) && expMs < nowMs;
}

export function isVehicleEligible(vehicle, nowMs = Date.now()) {
  if (!vehicle) return false;
  return vehicle.verification_status === 'approved' && Boolean(vehicle.is_active) && !isVehicleInsuranceExpired(vehicle, nowMs);
}

export function isSameLocation(a, b) {
  if (!a || !b) return false;
  if (a.latitude != null && b.latitude != null && a.longitude != null && b.longitude != null) {
    if (Math.abs(a.latitude - b.latitude) < 1e-5 && Math.abs(a.longitude - b.longitude) < 1e-5) {
      return true;
    }
  }
  return Boolean(a.displayName && b.displayName && a.displayName.trim().toLowerCase() === b.displayName.trim().toLowerCase());
}

function loadSavedDraft(storageKey) {
  try {
    const raw = sessionStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function RideMateOfferPage() {
  const auth = useContext(AuthContext);
  const user = auth?.user;
  const draftStorageKey = `${DRAFT_STORAGE_PREFIX}_${isDevPreviewActive() ? 'preview' : (user?.id || 'anon')}`;
  const saved = useMemo(() => loadSavedDraft(draftStorageKey), [draftStorageKey]);
  const chosen = useLocation().state ?? {}; // places picked on the RideMate home page
  const defaultIST = useMemo(() => getDefaultFutureIST(30), []);

  const [step, setStep] = useState(1);
  const [pickup, setPickup] = useState(chosen.pickup || saved?.pickup || null);
  const [destination, setDestination] = useState(chosen.destination || saved?.destination || null);
  const [stopSlots, setStopSlots] = useState(chosen.pickup ? [] : saved?.stops || []); // an empty slot is null
  const stops = useMemo(() => stopSlots.filter((s) => s?.latitude != null), [stopSlots]);
  const setStop = (i, v) => setStopSlots((list) => list.map((s, n) => (n === i ? v : s)));
  const [routeState, setRouteState] = useState({
    distanceMeters: null,
    durationSeconds: null,
    routeGeometry: null,
    routeStatus: 'idle',
    routeError: '',
    routeKey: '',
  });

  const [journeyDate, setJourneyDate] = useState(() => chosen.journeyDate || saved?.journeyDate || defaultIST.date);
  const [departureTime, setDepartureTime] = useState(() => saved?.departureTime || defaultIST.time);
  const [waitingMinutes, setWaitingMinutes] = useState(saved?.waitingMinutes ?? 10);

  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(saved?.selectedVehicleId || '');
  const [existingOccupants, setExistingOccupants] = useState(saved?.existingOccupants ?? 1);
  const [seatsOffered, setSeatsOffered] = useState(saved?.seatsOffered ?? 1);

  const [visibility, setVisibility] = useState(saved?.visibility || 'PUBLIC');
  const [maxDetour, setMaxDetour] = useState(saved?.maxDetour ?? 0);
  const [luggageAllowance, setLuggageAllowance] = useState(saved?.luggageAllowance || 'Small Backpack');
  const [helmetAvailable, setHelmetAvailable] = useState(saved?.helmetAvailable ?? true);
  const [notes, setNotes] = useState(saved?.notes || '');
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [draftId, setDraftId] = useState(null);
  const [draftBase, setDraftBase] = useState('');
  const [instantBooking, setInstantBooking] = useState(false);
  const [comfort, setComfort] = useState({ ac: false, smoking: false, pets: false });
  const [paySettings, setPaySettings] = useState({ payments_enabled: false });
  const [share, setShare] = useState(0);
  const [payout, setPayout] = useState({ upi: '', name: '' });
  const [submitting, setSubmitting] = useState(false);
  const [publishedRef, setPublishedRef] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          pickup,
          destination,
          stops,
          journeyDate,
          departureTime,
          waitingMinutes,
          selectedVehicleId,
          existingOccupants,
          seatsOffered,
          visibility,
          maxDetour,
          luggageAllowance,
          helmetAvailable,
          notes,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    draftStorageKey,
    pickup,
    destination,
    stops,
    journeyDate,
    departureTime,
    waitingMinutes,
    selectedVehicleId,
    existingOccupants,
    seatsOffered,
    visibility,
    maxDetour,
    luggageAllowance,
    helmetAvailable,
    notes,
  ]);

  useEffect(() => {
    if (isDevPreviewActive()) {
      setVehicles(DEV_PREVIEW_DATA.vehicles);
      return;
    }
    getMyRideVehicles().then(({ data }) => {
      setVehicles(data);
    });
    getRidePaymentSettings().then(setPaySettings);
    getPayoutAccount().then((a) => { if (a) setPayout({ upi: a.upi_id, name: a.account_name }); });
  }, []);

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) || null;
  const maxOfferable = computeMaxOfferableSeats(selectedVehicle, existingOccupants);
  const totalCapacity = Number(selectedVehicle?.registered_seating_capacity || 0);
  const availablePassengerSeats = Math.max(0, totalCapacity - existingOccupants);
  const unusedAvailableSeats = Math.max(0, maxOfferable - seatsOffered);

  const currentRouteKey = useMemo(
    () =>
      [pickup, ...stops, destination]
        .filter((p) => p?.latitude != null && p?.longitude != null)
        .map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
        .join('|'),
    [pickup, stops, destination],
  );

  useEffect(() => {
    setRouteState((prev) => {
      if (prev.routeKey === currentRouteKey) return prev;
      return {
        distanceMeters: null,
        durationSeconds: null,
        routeGeometry: null,
        routeStatus: 'idle',
        routeError: '',
        routeKey: currentRouteKey,
      };
    });
  }, [currentRouteKey]);

  const handleRouteStateChange = useMemo(
    () => (next) => {
      setRouteState((prev) => {
        if (next.routeKey && next.routeKey !== currentRouteKey) return prev;
        return next;
      });
    },
    [currentRouteKey],
  );

  const isCurrentRouteReady = routeState.routeStatus === 'success' && routeState.routeKey === currentRouteKey;
  const distanceKm = isCurrentRouteReady && routeState.distanceMeters != null ? (routeState.distanceMeters / 1000).toFixed(1) : null;
  const durationMinutes = isCurrentRouteReady && routeState.durationSeconds != null ? Math.max(1, Math.round(routeState.durationSeconds / 60)) : null;

  const hasValidRoute = Boolean(pickup?.latitude != null && destination?.latitude != null && !isSameLocation(pickup, destination));
  const hasValidSchedule = !isDepartureInPastIST(journeyDate, departureTime);
  const hasValidVehicle = Boolean(selectedVehicle && isVehicleEligible(selectedVehicle) && maxOfferable >= 1 && seatsOffered >= 1 && seatsOffered <= maxOfferable);
  const canPublish = hasValidRoute && routeState.routeStatus !== 'error' && routeState.routeStatus !== 'loading' && hasValidSchedule && hasValidVehicle && safetyAccepted && !submitting;

  const maxShare = maxContributionRupees({
    settings: paySettings, vehicleType: selectedVehicle?.vehicle_type, occupants: existingOccupants, seats: seatsOffered,
    distanceMeters: isCurrentRouteReady ? routeState.distanceMeters : null,
  });

  const estimatedArrival = useMemo(
    () => computeEstimatedArrivalIST(journeyDate, departureTime, durationMinutes != null ? durationMinutes * 60 : null),
    [journeyDate, departureTime, durationMinutes],
  );

  function handleSelectVehicle(v) {
    if (!isVehicleEligible(v)) return;
    setSelectedVehicleId(v.id);
    setExistingOccupants(1);
    const nextMax = computeMaxOfferableSeats(v, 1);
    setSeatsOffered(Math.min(1, nextMax));
    setError('');
  }

  function handleOccupantsChange(delta) {
    if (!selectedVehicle) return;
    const maxOcc = Math.max(1, selectedVehicle.registered_seating_capacity - 1);
    const nextOcc = Math.max(1, Math.min(maxOcc, existingOccupants + delta));
    setExistingOccupants(nextOcc);
    const nextMax = computeMaxOfferableSeats(selectedVehicle, nextOcc);
    if (seatsOffered > nextMax) setSeatsOffered(Math.max(1, nextMax));
  }

  function handleStep1Continue() {
    setError('');
    if (!pickup?.latitude || !pickup?.displayName) {
      setError('Please select a valid pickup location.');
      return;
    }
    if (!destination?.latitude || !destination?.displayName) {
      setError('Please select a valid destination location.');
      return;
    }
    if (isSameLocation(pickup, destination)) {
      setError('Pickup and destination must be different locations.');
      return;
    }
    const line = [pickup, ...stops, destination];
    if (line.some((p, i) => i > 0 && isSameLocation(p, line[i - 1]))) {
      setError('Each stop must be a different place.');
      return;
    }
    setStep(2);
  }

  function handleStep2Continue() {
    setError('');
    if (isDepartureInPastIST(journeyDate, departureTime)) {
      setError('Departure date and time must be in the future (IST).');
      return;
    }
    setStep(3);
  }

  function handleStep3Continue() {
    setError('');
    if (!selectedVehicle || !isVehicleEligible(selectedVehicle)) {
      setError('Please select an approved, eligible vehicle.');
      return;
    }
    if (maxOfferable < 1 || seatsOffered < 1) {
      setError('At least 1 passenger seat must be available to offer.');
      return;
    }
    setStep(4);
  }

  async function handleSaveOrPublish(publishNow) {
    setError('');
    if (!pickup?.latitude || !destination?.latitude || isSameLocation(pickup, destination)) {
      setError('Please select valid, distinct pickup and destination locations.');
      return;
    }
    if (publishNow && isDepartureInPastIST(journeyDate, departureTime)) {
      setError('Departure date and time must be in the future (IST).');
      return;
    }
    if (!selectedVehicle || !isVehicleEligible(selectedVehicle) || maxOfferable < 1 || seatsOffered < 1) {
      setError('Please select an approved, eligible vehicle with at least 1 available seat.');
      return;
    }
    if (publishNow && !safetyAccepted) {
      setError('Please accept the safety declaration before publishing.');
      return;
    }

    if (isDevPreviewActive()) {
      toast.success(publishNow ? 'Dev Preview: Ride published!' : 'Dev Preview: Draft saved!');
      if (publishNow) setPublishedRef('RM-PREVIEW1');
      return;
    }

    setSubmitting(true);
    const departureIso = new Date(`${journeyDate}T${departureTime}:00+05:30`).toISOString();
    // A saved draft keeps its places and vehicle. If those changed, start a new draft and drop the old one.
    const base = [currentRouteKey, selectedVehicle.id, existingOccupants, maxDetour, helmetAvailable].join('|');
    let currentDraftId = draftId;
    if (currentDraftId && draftBase !== base) {
      await cancelRide(currentDraftId, 'Replaced by an edited draft');
      currentDraftId = null;
    }
    if (!currentDraftId) {
      const { data, error: cErr } = await createRide({
        vehicleId: selectedVehicle.id,
        pickup,
        destination,
        departureAt: departureIso,
        existingOccupants,
        seatsOffered,
        maxDetourMeters: maxDetour,
        visibility,
        helmetAvailable,
      });
      if (cErr) { setSubmitting(false); setError(cErr); return; }
      currentDraftId = data?.ride_id;
      setDraftId(currentDraftId);
      setDraftBase(base);
    } else {
      const { error: uErr } = await updateRide(currentDraftId, {
        departureAt: departureIso,
        seatsOffered,
        waitingTimeMinutes: waitingMinutes,
        notes,
      });
      if (uErr) { setSubmitting(false); setError(uErr); return; }
    }

    if (isCurrentRouteReady) {
      const { error: rErr } = await configureRide(currentDraftId, {
        stops: stops.map((s) => ({ name: s.displayName, address: s.formattedAddress, lat: s.latitude, lon: s.longitude })),
        pickup_state: pickup.state ?? null,
        destination_state: destination.state ?? null,
        luggage_allowance: luggageCode(luggageAllowance),
        waiting_time_minutes: waitingMinutes,
        notes,
        instant_booking: instantBooking,
        ac_available: comfort.ac,
        smoking_allowed: comfort.smoking,
        pets_allowed: comfort.pets,
      });
      if (rErr) { setSubmitting(false); setError(rErr); return; }
      if (paySettings.payments_enabled) {
        const { error: aErr } = share > 0 ? await savePayoutAccount(payout) : { error: null };
        const { error: sErr } = aErr ? { error: aErr } : await setRideContribution(currentDraftId, share);
        if (sErr) { setSubmitting(false); setError(sErr); return; }
      }
    }

    if (publishNow && currentDraftId) {
      const { data: published, error: pErr } = await publishRide(currentDraftId);
      setSubmitting(false);
      if (pErr) { setError(pErr); return; }
      toast.success('Ride published!');
      setPublishedRef(published?.ride_reference || currentDraftId.slice(0, 8).toUpperCase());
      setDraftId(null);
      try { sessionStorage.removeItem(draftStorageKey); } catch { /* ignore */ }
    } else {
      setSubmitting(false);
      toast.success('Draft saved!');
    }
  }

  if (publishedRef) {
    return (
      <RideMateLayout previewMode={isDevPreviewActive()}>
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#12B76A]" />
          <h1 className="mt-4 text-2xl font-bold text-[#101828]">Ride Published</h1>
          <p className="mt-2 text-sm text-[#667085]">Reference: <span className="font-mono font-bold text-ink">{publishedRef}</span></p>
          <p className="mt-1 text-xs text-[#667085]">{pickup?.displayName} &rarr; {destination?.displayName}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => { setPublishedRef(''); setStep(1); }} className="rounded-xl bg-action-700 px-5 py-2.5 text-sm font-bold text-white">
              Offer Another Ride
            </button>
            <Link to="/customer/ridemate/rides?tab=offered" className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-[#101828]">My Rides</Link>
            <Link to="/ridemate" className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-[#101828]">
              Back to RideMate
            </Link>
          </div>
        </div>
      </RideMateLayout>
    );
  }

  const summaryPanel = (
    <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink">Live Journey Summary</h3>
        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-action-700">Step 0{step}/05</span>
      </div>

      {hasValidRoute ? (
        <RideRouteMap pickup={pickup} destination={destination} stops={stops} onRouteStateChange={handleRouteStateChange} />
      ) : (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-[#667085]">
          Select both pickup and destination to preview the road route map.
        </div>
      )}

      <div className="space-y-2.5 text-xs">
        <div className="flex items-start gap-2">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-action-700" />
          <div>
            <div className="font-semibold text-[#667085]">Pickup</div>
            <div className="font-bold text-[#101828]">{pickup?.displayName || 'Not selected'}</div>
          </div>
        </div>
        {stops.length > 0 ? (
          <div className="flex items-start gap-2">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-ink" />
            <div>
              <div className="font-semibold text-[#667085]">Intermediate Stops</div>
              <div className="font-medium text-[#101828]">{stops.map((s) => s.displayName).join(' • ')}</div>
            </div>
          </div>
        ) : null}
        <div className="flex items-start gap-2">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#12B76A]" />
          <div>
            <div className="font-semibold text-[#667085]">Destination</div>
            <div className="font-bold text-[#101828]">{destination?.displayName || 'Not selected'}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
        <div>
          <div className="text-[#667085]">Road Distance</div>
          <div className="font-bold text-[#101828]">{distanceKm ? `${distanceKm} km` : routeState.routeStatus === 'loading' ? 'Calculating...' : '—'}</div>
        </div>
        <div>
          <div className="text-[#667085]">Est. Duration</div>
          <div className="font-bold text-[#101828]">{durationMinutes ? `${durationMinutes} mins` : routeState.routeStatus === 'loading' ? 'Calculating...' : '—'}</div>
        </div>
        <div>
          <div className="text-[#667085]">Departure</div>
          <div className="font-bold text-[#101828]">{formatISTDateTime(journeyDate, departureTime)}</div>
        </div>
        <div>
          <div className="text-[#667085]">Est. Arrival</div>
          <div className="font-bold text-[#101828]">{estimatedArrival?.fullLabel || '—'}</div>
        </div>
        <div>
          <div className="text-[#667085]">Vehicle</div>
          <div className="font-bold text-[#101828]">{selectedVehicle ? `${selectedVehicle.manufacturer} ${selectedVehicle.model}` : 'Not selected'}</div>
        </div>
        <div>
          <div className="text-[#667085]">Offered Seats</div>
          <div className="font-bold text-[#101828]">{selectedVehicle ? `${seatsOffered} seat${seatsOffered > 1 ? 's' : ''}` : '—'}</div>
        </div>
        <div className="col-span-2">
          <div className="text-[#667085]">Visibility</div>
          <div className="font-bold text-[#101828]">{VISIBILITY_LABELS[visibility]}</div>
        </div>
      </div>
    </div>
  );

  return (
    <RideMateLayout previewMode={isDevPreviewActive()}>
      <div className="mb-6 flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-3 text-xs font-bold">
        {STEPS.map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            onClick={() => { if (idx + 1 <= step) setStep(idx + 1); }}
            className={step === idx + 1 ? 'text-action-700' : step > idx + 1 ? 'text-[#12B76A]' : 'text-[#667085]'}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="mb-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSummaryOpen((o) => !o)}
          className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-ink shadow-sm"
        >
          <span>Live Journey Summary &amp; Map</span>
          {mobileSummaryOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {mobileSummaryOpen ? <div className="mt-3">{summaryPanel}</div> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          {step === 1 ? (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-[#101828]">Plan Your Route</h1>
              <RideLocationSelector value={pickup} onChange={setPickup} placeholder="Pickup location" ariaLabel="Pickup location" iconColor="#FF6B2C" />
              <button
                type="button"
                onClick={() => { setPickup(destination); setDestination(pickup); setStopSlots((s) => [...s].reverse()); }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Swap Pickup &amp; Destination
              </button>
              <RideLocationSelector value={destination} onChange={setDestination} placeholder="Destination location" ariaLabel="Destination location" iconColor="#12B76A" />
              {stopSlots.map((s, i) => (
                <div key={i} className="flex items-start gap-2">
                  <div className="flex-1"><RideLocationSelector value={s} onChange={(v) => setStop(i, v)} placeholder={`Stop ${i + 1}`} ariaLabel={`Stop ${i + 1}`} iconColor="#0B1739" /></div>
                  <button type="button" onClick={() => setStopSlots((list) => list.filter((_, n) => n !== i))} className="py-3 text-xs font-bold text-rose-700">Remove</button>
                </div>
              ))}
              {stopSlots.length < 3 ? <button type="button" onClick={() => setStopSlots((s) => [...s, null])} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink"><Plus className="h-3.5 w-3.5" /> Add a stop on the way</button> : null}
              <button type="button" onClick={handleStep1Continue} className="w-full rounded-xl bg-action-700 py-3 text-sm font-bold text-white">
                Continue to Schedule
              </button>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Schedule Your Journey</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="offer-journey-date" className="block text-xs font-semibold text-[#667085]">Journey Date (IST)</label>
                  <input id="offer-journey-date" type="date" value={journeyDate} onChange={(e) => setJourneyDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="offer-departure-time" className="block text-xs font-semibold text-[#667085]">Departure Time (IST)</label>
                  <input id="offer-departure-time" type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-[#667085]">
                Scheduled Departure: <strong className="text-[#101828]">{formatISTDateTime(journeyDate, departureTime)}</strong>
                {estimatedArrival ? <span className="block mt-1">Estimated Arrival: <strong className="text-[#101828]">{estimatedArrival.fullLabel}</strong></span> : null}
              </div>
              <div>
                <label htmlFor="offer-waiting-time" className="block text-xs font-semibold text-[#667085]">Waiting Time (minutes)</label>
                <input id="offer-waiting-time" type="number" min={0} max={60} value={waitingMinutes} onChange={(e) => setWaitingMinutes(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(1)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
                <button type="button" onClick={handleStep2Continue} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Continue to Vehicle</button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Select Vehicle &amp; Seats</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {vehicles.map((v) => {
                  const expired = isVehicleInsuranceExpired(v);
                  const eligible = isVehicleEligible(v);
                  const selected = selectedVehicleId === v.id;
                  const maxPass = computeMaxOfferableSeats(v, 1);
                  const badgeClass = expired
                    ? 'bg-rose-100 text-rose-700'
                    : v.verification_status === 'approved'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800';
                  const badgeLabel = expired ? 'Expired Insurance' : v.verification_status === 'approved' ? 'Approved' : 'Pending';
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={!eligible}
                      onClick={() => handleSelectVehicle(v)}
                      className={`relative rounded-2xl border-2 p-4 text-left transition ${selected ? 'border-action-700 bg-orange-50/40' : 'border-slate-200'} ${!eligible ? 'cursor-not-allowed opacity-60' : 'hover:border-slate-300'}`}
                    >
                      {selected ? (
                        <span className="absolute right-3 top-3 rounded-full bg-action-700 p-0.5 text-white">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : null}
                      <div className="mb-2 flex justify-center">
                        <VehicleCardArtwork type={v.vehicle_type} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[#101828]">{v.manufacturer} {v.model}</div>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}>{badgeLabel}</span>
                      </div>
                      <div className="mt-1.5 inline-block rounded border-2 border-slate-800 bg-amber-50 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-slate-900">
                        {formatRegistrationNumber(v.registration_number)}
                      </div>
                      <div className="mt-2 text-xs text-[#667085]">
                        {v.vehicle_colour} &bull; {v.fuel_type}
                      </div>
                      <div className="mt-1 text-[11px] text-[#667085]">
                        Verified capacity: <strong className="text-[#101828]">{v.registered_seating_capacity}</strong> &bull; Max passenger seats: <strong className="text-[#101828]">{maxPass}</strong>
                      </div>
                    </button>
                  );
                })}
                <Link
                  to="/customer/ridemate/vehicles/new"
                  className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 p-4 text-center text-sm font-bold text-ink hover:border-action-700 hover:text-action-700"
                >
                  <Plus className="mb-1 h-5 w-5" />
                  + Add New Vehicle
                </Link>
              </div>

              {selectedVehicle ? (
                <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#101828]">Already travelling (including driver)</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Decrease occupants"
                        disabled={existingOccupants <= 1}
                        onClick={() => handleOccupantsChange(-1)}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold">{existingOccupants}</span>
                      <button
                        type="button"
                        aria-label="Increase occupants"
                        disabled={existingOccupants >= Math.max(1, totalCapacity - 1)}
                        onClick={() => handleOccupantsChange(1)}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#101828]">Seats offered</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Decrease seats offered"
                        disabled={seatsOffered <= 1}
                        onClick={() => setSeatsOffered((s) => Math.max(1, s - 1))}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold">{seatsOffered}</span>
                      <button
                        type="button"
                        aria-label="Increase seats offered"
                        disabled={seatsOffered >= maxOfferable}
                        onClick={() => setSeatsOffered((s) => Math.min(maxOfferable, s + 1))}
                        className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-xs sm:grid-cols-3">
                    <div><span className="text-[#667085]">Total registered capacity:</span> <strong>{totalCapacity}</strong></div>
                    <div><span className="text-[#667085]">Already travelling:</span> <strong>{existingOccupants}</strong></div>
                    <div><span className="text-[#667085]">Available passenger seats:</span> <strong>{availablePassengerSeats}</strong></div>
                    <div><span className="text-[#667085]">Seats offered:</span> <strong>{seatsOffered}</strong></div>
                    <div><span className="text-[#667085]">Unused available seats:</span> <strong>{unusedAvailableSeats}</strong></div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 p-4 text-center text-xs text-[#667085]">
                  Please select an approved vehicle above to configure seats.
                </div>
              )}

              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(2)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
                <button type="button" onClick={handleStep3Continue} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Continue to Preferences</button>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Ride Preferences</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="offer-visibility" className="block text-xs font-semibold text-[#667085]">Visibility</label>
                  <select id="offer-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                    <option value="PUBLIC">Public (All verified members)</option>
                    <option value="COLLEGE_ONLY">College Only (Verified campus peers)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="offer-detour" className="block text-xs font-semibold text-[#667085]">Max Detour</label>
                  <select id="offer-detour" value={maxDetour} onChange={(e) => setMaxDetour(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                    <option value={0}>No detour</option>
                    <option value={1000}>Up to 1 km</option>
                    <option value={2000}>Up to 2 km</option>
                    <option value={5000}>Up to 5 km</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="offer-luggage" className="block text-xs font-semibold text-[#667085]">Luggage Allowance</label>
                <select id="offer-luggage" value={luggageAllowance} onChange={(e) => setLuggageAllowance(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                  {LUGGAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              {selectedVehicle && TWO_WHEELER_TYPES.includes(selectedVehicle.vehicle_type) ? (
                <label className="flex items-center gap-2 text-xs font-semibold text-[#101828]">
                  <input type="checkbox" checked={helmetAvailable} onChange={(e) => setHelmetAvailable(e.target.checked)} />
                  Spare helmet available for passenger
                </label>
              ) : null}
              <label className="flex items-start gap-2 text-xs font-semibold text-[#101828]">
                <input type="checkbox" className="mt-0.5" checked={instantBooking} onChange={(e) => setInstantBooking(e.target.checked)} />
                Instant booking: confirm passengers on my route without asking me
              </label>
              <div className="flex flex-wrap gap-4 text-xs font-semibold text-[#101828]">
                {[['ac', 'AC'], ['smoking', 'Smoking allowed'], ['pets', 'Pets allowed']].map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" checked={comfort[k]} onChange={(e) => setComfort({ ...comfort, [k]: e.target.checked })} /> {label}
                  </label>
                ))}
              </div>
              {paySettings.payments_enabled ? <RideContributionFields max={maxShare} value={share} onChange={setShare} payout={payout} onPayoutChange={setPayout} /> : null}
              <div>
                <label htmlFor="offer-notes" className="block text-xs font-semibold text-[#667085]">Additional Instructions</label>
                <textarea id="offer-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" placeholder="Pickup landmark or timing notes..." />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(3)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
                <button type="button" onClick={() => setStep(5)} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Review &amp; Publish</button>
              </div>
            </div>
          ) : null}

          {step === 5 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Review &amp; Publish Ride</h2>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-ink"><MapPin className="h-3.5 w-3.5 text-action-700" /> A. Journey Details</span>
                  <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1 text-xs font-bold text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                <div className="grid gap-1 text-xs text-[#667085]">
                  <div>Pickup: <strong className="text-[#101828]">{pickup?.displayName || 'Not set'}</strong></div>
                  <div>Destination: <strong className="text-[#101828]">{destination?.displayName || 'Not set'}</strong></div>
                  <div>Intermediate stops: <strong className="text-[#101828]">{stops.length ? stops.map((s) => s.displayName).join(', ') : 'None'}</strong></div>
                  <div>Distance: <strong className="text-[#101828]">{distanceKm ? `${distanceKm} km` : routeState.routeStatus === 'loading' ? 'Calculating...' : routeState.routeStatus === 'error' ? 'Unavailable' : '—'}</strong> &bull; Duration: <strong className="text-[#101828]">{durationMinutes ? `${durationMinutes} mins` : routeState.routeStatus === 'loading' ? 'Calculating...' : routeState.routeStatus === 'error' ? 'Unavailable' : '—'}</strong></div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-ink"><Calendar className="h-3.5 w-3.5 text-action-700" /> B. Schedule</span>
                  <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1 text-xs font-bold text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                <div className="grid gap-1 text-xs text-[#667085]">
                  <div>Departure: <strong className="text-[#101828]">{formatISTDateTime(journeyDate, departureTime)}</strong></div>
                  <div>Estimated arrival: <strong className="text-[#101828]">{estimatedArrival?.fullLabel || 'Calculated after route loads'}</strong></div>
                  <div>Waiting time: <strong className="text-[#101828]">{waitingMinutes} mins</strong></div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-ink"><Car className="h-3.5 w-3.5 text-action-700" /> C. Vehicle Details</span>
                  <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1 text-xs font-bold text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                {selectedVehicle ? (
                  <div className="flex items-center gap-4 text-xs text-[#667085]">
                    <div className="shrink-0"><VehicleCardArtwork type={selectedVehicle.vehicle_type} /></div>
                    <div className="space-y-1">
                      <div className="font-bold text-[#101828]">{selectedVehicle.manufacturer} {selectedVehicle.model} ({selectedVehicle.vehicle_colour})</div>
                      <div>Registration: <strong className="font-mono text-[#101828]">{formatRegistrationNumber(selectedVehicle.registration_number)}</strong></div>
                      <div>Capacity: <strong className="text-[#101828]">{totalCapacity}</strong> &bull; Existing occupants: <strong className="text-[#101828]">{existingOccupants}</strong> &bull; Offered seats: <strong className="text-[#101828]">{seatsOffered}</strong></div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-rose-600">No vehicle selected.</div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-ink"><Users className="h-3.5 w-3.5 text-action-700" /> D. Ride Preferences</span>
                  <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1 text-xs font-bold text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                <div className="grid gap-1 text-xs text-[#667085]">
                  <div>Visibility: <strong className="text-[#101828]">{VISIBILITY_LABELS[visibility]}</strong></div>
                  <div>Maximum detour: <strong className="text-[#101828]">{maxDetour === 0 ? 'No detour' : `${maxDetour / 1000} km`}</strong></div>
                  <div>Luggage allowance: <strong className="text-[#101828]">{luggageAllowance}</strong></div>
                  {selectedVehicle && TWO_WHEELER_TYPES.includes(selectedVehicle.vehicle_type) ? (
                    <div>Helmet availability: <strong className="text-[#101828]">{helmetAvailable ? 'Spare helmet available' : 'Passenger must bring helmet'}</strong></div>
                  ) : null}
                  {paySettings.payments_enabled ? <div>Petrol and toll share: <strong className="text-[#101828]">{share ? `₹${share} per seat` : 'Free'}</strong></div> : null}
                  <div>Additional instructions: <strong className="text-[#101828]">{notes || 'None'}</strong></div>
                </div>
              </div>

              <label className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-[#101828]">
                <input type="checkbox" checked={safetyAccepted} onChange={(e) => setSafetyAccepted(e.target.checked)} className="mt-0.5" />
                <span><ShieldCheck className="mr-1 inline h-4 w-4 text-[#12B76A]" /> E. Safety Declaration: I confirm this is a non-commercial shared journey and my vehicle documents are valid.</span>
              </label>

              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => setStep(4)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold">Back</button>
                <button type="button" disabled={submitting} onClick={() => handleSaveOrPublish(false)} className="rounded-xl border border-ink px-4 py-3 text-sm font-bold text-ink disabled:opacity-50">Save as Draft</button>
                <button type="button" disabled={!canPublish} onClick={() => handleSaveOrPublish(true)} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white disabled:opacity-50">
                  {submitting ? 'Publishing...' : 'Publish Ride'}
                </button>
              </div>
            </div>
          ) : null}

          {error ? <div className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</div> : null}
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <div className="lg:sticky lg:top-6">{summaryPanel}</div>
        </div>
      </div>
    </RideMateLayout>
  );
}
