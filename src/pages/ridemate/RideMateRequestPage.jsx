import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  MapPin,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import { AuthContext } from '../../context/AuthContext';
import { DEV_PREVIEW_DATA, isDevPreviewActive } from '../../services/rideDevPreview';
import {
  cancelPassengerRideRequest,
  createPassengerRideRequest,
  getMyRideInvites,
  getMyPassengerRideRequests,
  updatePassengerRideRequest,
} from '../../services/rideService';
import { formatRideTime } from '../../utils/rideFormat';
import { getDefaultFutureIST, isDepartureInPastIST, isSameLocation } from './RideMateOfferPage';

const STEPS = ['01 Journey', '02 Schedule', '03 Preferences', '04 Review'];
const DRAFT_PREFIX = 'ridemate_request_draft_v1';

export default function RideMateRequestPage() {
  const auth = useContext(AuthContext);
  const user = auth?.user;
  const location = useLocation();
  const initialState = location.state || {};
  const previewMode = isDevPreviewActive();
  const draftKey = `${DRAFT_PREFIX}_${previewMode ? 'preview' : (user?.id || 'anon')}`;

  const saved = useMemo(() => {
    try {
      const raw = sessionStorage.getItem(draftKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [draftKey]);

  const defaultIST = useMemo(() => getDefaultFutureIST(60), []);

  const [step, setStep] = useState(1);
  const [pickup, setPickup] = useState(initialState.pickup || saved?.pickup || null);
  const [destination, setDestination] = useState(initialState.destination || saved?.destination || null);
  const [routeState, setRouteState] = useState({ distanceMeters: null, durationSeconds: null, routeStatus: 'idle', routeKey: '' });

  const [journeyDate, setJourneyDate] = useState(initialState.journeyDate || saved?.journeyDate || defaultIST.date);
  const [earliestTime, setEarliestTime] = useState(initialState.preferredTime || saved?.earliestTime || defaultIST.time);
  const [latestTime, setLatestTime] = useState(() => {
    const [h, m] = (initialState.preferredTime || saved?.earliestTime || defaultIST.time).split(':').map(Number);
    const nextH = String((h + 1) % 24).padStart(2, '0');
    return `${nextH}:${String(m).padStart(2, '0')}`;
  });
  const [requiredSeats, setRequiredSeats] = useState(initialState.requiredSeats || saved?.requiredSeats || 1);

  const [vehiclePref, setVehiclePref] = useState(saved?.vehiclePref || 'any');
  const [maxWalkMeters, setMaxWalkMeters] = useState(saved?.maxWalkMeters || 1000);
  const [luggageAllowance, setLuggageAllowance] = useState(saved?.luggageAllowance || 'Small Backpack');
  const [visibility, setVisibility] = useState(saved?.visibility || 'PUBLIC');
  const [notes, setNotes] = useState(saved?.notes || '');
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState(null);
  const [myRequests, setMyRequests] = useState([]);
  const [invites, setInvites] = useState([]);
  const [error, setError] = useState('');

  const collegeVerified = previewMode ? DEV_PREVIEW_DATA.eligibility.college_verified : Boolean(user?.college_verified);
  const twoWheelerDisabled = requiredSeats > 1;

  useEffect(() => {
    if (twoWheelerDisabled && (vehiclePref === 'motorcycle' || vehiclePref === 'scooter')) {
      setVehiclePref('any');
    }
  }, [twoWheelerDisabled, vehiclePref]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({ pickup, destination, journeyDate, earliestTime, latestTime, requiredSeats, vehiclePref, maxWalkMeters, luggageAllowance, visibility, notes }),
      );
    } catch {
      // ignore
    }
  }, [draftKey, pickup, destination, journeyDate, earliestTime, latestTime, requiredSeats, vehiclePref, maxWalkMeters, luggageAllowance, visibility, notes]);

  useEffect(() => {
    if (previewMode) return;
    getMyPassengerRideRequests().then(({ data }) => {
      if (data?.length) setMyRequests(data);
    });
    getMyRideInvites()?.then((list) => setInvites(list ?? []));
  }, [previewMode]);

  const hasValidRoute = Boolean(pickup?.latitude != null && destination?.latitude != null && !isSameLocation(pickup, destination));
  const distanceKm = routeState.routeStatus === 'success' && routeState.distanceMeters != null ? (routeState.distanceMeters / 1000).toFixed(1) : null;
  const durationMinutes = routeState.routeStatus === 'success' && routeState.durationSeconds != null ? Math.max(1, Math.round(routeState.durationSeconds / 60)) : null;

  function handleStep1Continue() {
    setError('');
    if (!pickup?.latitude || !destination?.latitude) {
      setError('Please select both pickup and destination locations.');
      return;
    }
    if (isSameLocation(pickup, destination)) {
      setError('Pickup and destination must be different.');
      return;
    }
    setStep(2);
  }

  function handleStep2Continue() {
    setError('');
    if (isDepartureInPastIST(journeyDate, earliestTime)) {
      setError('Earliest departure must be in the future (IST).');
      return;
    }
    if (latestTime <= earliestTime) {
      setError('Latest acceptable departure must be after earliest departure.');
      return;
    }
    setStep(3);
  }

  async function handleSubmit() {
    setError('');
    if (!hasValidRoute) {
      setError('Please select valid, distinct pickup and destination locations.');
      return;
    }
    if (isDepartureInPastIST(journeyDate, earliestTime) || latestTime <= earliestTime) {
      setError('Please provide a valid future departure window (IST).');
      return;
    }
    if (visibility === 'COLLEGE_ONLY' && !collegeVerified) {
      setError('College-only visibility requires verified college membership.');
      return;
    }
    if (!safetyAccepted) {
      setError('Please accept the safety acknowledgement before submitting.');
      return;
    }
    if (submitting) return;

    if (previewMode) {
      const req = {
        id: `req-preview-${Date.now()}`,
        request_reference: 'REQ-PREVIEW1',
        pickup_name: pickup.displayName,
        destination_name: destination.displayName,
        departure_window: `${journeyDate} ${earliestTime}–${latestTime} IST`,
        required_seats: requiredSeats,
        vehicle_preference: vehiclePref,
        status: 'open',
      };
      setSubmittedRequest(req);
      setMyRequests((prev) => [req, ...prev]);
      toast.success('Dev Preview: Ride request submitted!');
      return;
    }

    setSubmitting(true);
    const desiredIso = new Date(`${journeyDate}T${earliestTime}:00+05:30`).toISOString();
    const flexMinutes = Math.min(180, Math.max(15, Math.round((new Date(`${journeyDate}T${latestTime}:00+05:30`) - new Date(`${journeyDate}T${earliestTime}:00+05:30`)) / 60000)));
    const { data, error: rpcErr } = await createPassengerRideRequest({
      pickup,
      destination,
      desiredDepartureAt: desiredIso,
      requiredSeats,
      flexMinutes,
      visibility,
    });
    setSubmitting(false);
    if (rpcErr) {
      setError(rpcErr);
      return;
    }
    const req = {
      id: data?.request_id || `req-${Date.now()}`,
      request_reference: data?.request_reference || 'REQ-SUBMITTED',
      pickup_name: pickup.displayName,
      destination_name: destination.displayName,
      departure_window: `${journeyDate} ${earliestTime}–${latestTime} IST`,
      required_seats: requiredSeats,
      vehicle_preference: vehiclePref,
      status: 'open',
    };
    setSubmittedRequest(req);
    setMyRequests((prev) => [req, ...prev]);
    try { sessionStorage.removeItem(draftKey); } catch { /* ignore */ }
    toast.success('Ride request submitted!');
  }

  async function handleCancelRequest(reqId) {
    if (previewMode) {
      setMyRequests((prev) => prev.map((r) => (r.id === reqId ? { ...r, status: 'cancelled' } : r)));
      if (submittedRequest?.id === reqId) setSubmittedRequest((s) => ({ ...s, status: 'cancelled' }));
      toast.success('Dev Preview: Request cancelled.');
      return;
    }
    const { error: cErr } = await cancelPassengerRideRequest(reqId);
    if (cErr) toast.error(cErr);
    else {
      setMyRequests((prev) => prev.map((r) => (r.id === reqId ? { ...r, status: 'cancelled' } : r)));
      if (submittedRequest?.id === reqId) setSubmittedRequest((s) => ({ ...s, status: 'cancelled' }));
      toast.success('Request cancelled.');
    }
  }

  async function handleIncrementSeats(req) {
    const nextSeats = (req.required_seats || 1) + 1;
    if (previewMode) {
      setMyRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, required_seats: nextSeats } : r)));
      toast.success('Dev Preview: Request updated.');
      return;
    }
    const { error: uErr } = await updatePassengerRideRequest(req.id, { requiredSeats: nextSeats });
    if (uErr) toast.error(uErr);
    else {
      setMyRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, required_seats: nextSeats } : r)));
      toast.success('Request updated.');
    }
  }

  if (submittedRequest) {
    return (
      <RideMateLayout previewMode={previewMode}>
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#12B76A]" />
          <h1 className="mt-4 text-2xl font-bold text-[#101828]">Ride Request Submitted</h1>
          <p className="mt-2 text-xs font-mono font-bold text-ink">{submittedRequest.request_reference}</p>
          <p className="mt-2 text-sm text-[#667085]">Drivers going your way can see your first name, your time and how far you are from their route. They cannot see your places. If a driver invites you, it appears here and in My Rides.</p>
          <div className="mt-4 space-y-1 rounded-2xl bg-slate-50 p-4 text-left text-xs text-[#667085]">
            <div>Pickup: <strong className="text-[#101828]">{submittedRequest.pickup_name}</strong></div>
            <div>Destination: <strong className="text-[#101828]">{submittedRequest.destination_name}</strong></div>
            <div>Window: <strong className="text-[#101828]">{submittedRequest.departure_window}</strong></div>
            <div>Seats: <strong className="text-[#101828]">{submittedRequest.required_seats}</strong> &bull; Status: <strong className="text-[#101828]">{submittedRequest.status}</strong></div>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {submittedRequest.status === 'open' ? (
              <button type="button" onClick={() => handleCancelRequest(submittedRequest.id)} className="inline-flex items-center gap-1 rounded-xl border border-rose-300 px-4 py-2.5 text-xs font-bold text-rose-700">
                <Trash2 className="h-3.5 w-3.5" /> Cancel Request
              </button>
            ) : null}
            <button type="button" onClick={() => { setSubmittedRequest(null); setStep(1); }} className="rounded-xl bg-action-700 px-5 py-2.5 text-xs font-bold text-white">
              Submit Another Request
            </button>
            <Link to={previewMode ? '/customer/ridemate/find?preview=1' : '/customer/ridemate/find'} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-[#101828]">
              Search Rides
            </Link>
          </div>
        </div>
      </RideMateLayout>
    );
  }

  const summaryPanel = (
    <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold uppercase tracking-wide text-ink">Request Summary</h3>
        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-action-700">Step 0{step}/04</span>
      </div>
      {hasValidRoute ? (
        <RideRouteMap pickup={pickup} destination={destination} onRouteStateChange={setRouteState} />
      ) : (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-[#667085]">
          Select pickup and destination to preview route.
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
        <div><span className="text-[#667085]">Distance</span><div className="font-bold text-[#101828]">{distanceKm ? `${distanceKm} km` : '—'}</div></div>
        <div><span className="text-[#667085]">Duration</span><div className="font-bold text-[#101828]">{durationMinutes ? `${durationMinutes} mins` : '—'}</div></div>
        <div><span className="text-[#667085]">Window</span><div className="font-bold text-[#101828]">{earliestTime}–{latestTime} IST</div></div>
        <div><span className="text-[#667085]">Seats</span><div className="font-bold text-[#101828]">{requiredSeats}</div></div>
      </div>
    </div>
  );

  return (
    <RideMateLayout previewMode={previewMode}>
      <div className="mb-6 flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-3 text-xs font-bold">
        {STEPS.map((lbl, idx) => (
          <button key={lbl} type="button" onClick={() => { if (idx + 1 <= step) setStep(idx + 1); }} className={step === idx + 1 ? 'text-action-700' : step > idx + 1 ? 'text-[#12B76A]' : 'text-[#667085]'}>
            {lbl}
          </button>
        ))}
      </div>

      <div className="mb-4 lg:hidden">
        <button type="button" onClick={() => setMobileSummaryOpen((o) => !o)} className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-ink">
          <span>Journey Summary &amp; Map</span>
          {mobileSummaryOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {mobileSummaryOpen ? <div className="mt-3">{summaryPanel}</div> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          {step === 1 ? (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-[#101828]">Request a Ride — Journey</h1>
              <RideLocationSelector value={pickup} onChange={setPickup} placeholder="Pickup location" ariaLabel="Pickup location" iconColor="#FF6B2C" />
              <button type="button" onClick={() => { setPickup(destination); setDestination(pickup); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <ArrowLeftRight className="h-3.5 w-3.5" /> Swap Pickup &amp; Destination
              </button>
              <RideLocationSelector value={destination} onChange={setDestination} placeholder="Destination location" ariaLabel="Destination location" iconColor="#12B76A" />
              <button type="button" onClick={handleStep1Continue} className="w-full rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Continue to Schedule</button>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Schedule &amp; Seats</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="req-date" className="block text-xs font-semibold text-[#667085]">Journey Date (IST)</label>
                  <input id="req-date" type="date" value={journeyDate} min={defaultIST.date} onChange={(e) => setJourneyDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="req-seats" className="block text-xs font-semibold text-[#667085]">Required Passenger Seats</label>
                  <input id="req-seats" type="number" min={1} max={6} value={requiredSeats} onChange={(e) => setRequiredSeats(Math.max(1, Number(e.target.value)))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="req-earliest" className="block text-xs font-semibold text-[#667085]">Earliest Acceptable Departure (IST)</label>
                  <input id="req-earliest" type="time" value={earliestTime} onChange={(e) => setEarliestTime(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
                <div>
                  <label htmlFor="req-latest" className="block text-xs font-semibold text-[#667085]">Latest Acceptable Departure (IST)</label>
                  <input id="req-latest" type="time" value={latestTime} onChange={(e) => setLatestTime(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
                </div>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(1)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
                <button type="button" onClick={handleStep2Continue} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Continue to Preferences</button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Passenger Preferences</h2>
              <div>
                <label htmlFor="req-vehicle" className="block text-xs font-semibold text-[#667085]">Preferred Vehicle</label>
                <select id="req-vehicle" value={vehiclePref} onChange={(e) => setVehiclePref(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                  <option value="any">Any vehicle</option>
                  <option value="motorcycle" disabled={twoWheelerDisabled}>Motorcycle {twoWheelerDisabled ? '(Unavailable for >1 seat)' : ''}</option>
                  <option value="scooter" disabled={twoWheelerDisabled}>Scooter {twoWheelerDisabled ? '(Unavailable for >1 seat)' : ''}</option>
                  <option value="car">Car</option>
                  <option value="suv">SUV / MUV</option>
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="req-walk" className="block text-xs font-semibold text-[#667085]">Max Walking Distance</label>
                  <select id="req-walk" value={maxWalkMeters} onChange={(e) => setMaxWalkMeters(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                    <option value={500}>Up to 500 m</option>
                    <option value={1000}>Up to 1 km</option>
                    <option value={2000}>Up to 2 km</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="req-luggage" className="block text-xs font-semibold text-[#667085]">Luggage Allowance</label>
                  <select id="req-luggage" value={luggageAllowance} onChange={(e) => setLuggageAllowance(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                    <option value="Small Backpack">Small Backpack</option>
                    <option value="Cabin Bag">Cabin Bag</option>
                    <option value="No Luggage">No Luggage</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="req-visibility" className="block text-xs font-semibold text-[#667085]">Visibility</label>
                <select id="req-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                  <option value="PUBLIC">Public (All verified members)</option>
                  <option value="COLLEGE_ONLY" disabled={!collegeVerified}>College Only {!collegeVerified ? '(Requires college verification)' : ''}</option>
                </select>
                <p className="mt-1 text-[11px] text-[#667085]">Private invitations are not available yet.</p>
              </div>
              <div>
                <label htmlFor="req-notes" className="block text-xs font-semibold text-[#667085]">Additional Journey Instructions</label>
                <textarea id="req-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(2)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
                <button type="button" onClick={() => setStep(4)} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white">Review Request</button>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Review &amp; Submit Request</h2>
              <div className="rounded-2xl border border-slate-200 p-4 text-xs">
                <div className="mb-1 flex items-center justify-between font-bold text-ink">
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-action-700" /> Journey</span>
                  <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1 text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                <div>{pickup?.displayName} &rarr; {destination?.displayName}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 p-4 text-xs">
                <div className="mb-1 flex items-center justify-between font-bold text-ink">
                  <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5 text-action-700" /> Schedule</span>
                  <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1 text-action-700"><Edit3 className="h-3 w-3" /> Edit</button>
                </div>
                <div>{journeyDate} &bull; {earliestTime}–{latestTime} IST &bull; {requiredSeats} seat(s)</div>
              </div>
              <label className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-[#101828]">
                <input type="checkbox" checked={safetyAccepted} onChange={(e) => setSafetyAccepted(e.target.checked)} className="mt-0.5" />
                <span><ShieldCheck className="mr-1 inline h-4 w-4 text-[#12B76A]" /> I confirm this is a non-commercial shared travel request.</span>
              </label>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(3)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold">Back</button>
                <button type="button" disabled={submitting || !safetyAccepted} onClick={handleSubmit} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white disabled:opacity-50">
                  {submitting ? 'Submitting...' : 'Submit Ride Request'}
                </button>
              </div>
            </div>
          ) : null}

          {error ? <div className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</div> : null}

          {myRequests.length > 0 ? (
            <div className="mt-8 border-t border-slate-200 pt-5">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-ink">My Submitted Requests</h3>
              <div className="space-y-2">
                {myRequests.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3 text-xs">
                    <div>
                      <div className="font-bold text-[#101828]">{r.pickup_name} &rarr; {r.destination_name}</div>
                      <div className="text-[#667085]">{r.required_seats} seat(s) &bull; Status: <strong>{r.status}</strong></div>
                    </div>
                    {invites.filter((v) => v.request_id === r.id).map((v) => (
                      <Link key={v.ride_id} to={`/customer/ridemate/rides/${v.ride_id}`} className="w-full rounded-xl bg-emerald-50 px-3 py-2 font-bold text-emerald-900">{v.driver.name} is going your way, {formatRideTime(v.departure_at)}. See the ride</Link>
                    ))}
                    {String(r.status).toLowerCase() === 'open' ? (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => handleIncrementSeats(r)} className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold">+1 Seat</button>
                        <button type="button" onClick={() => handleCancelRequest(r.id)} className="rounded-lg border border-rose-300 px-2.5 py-1 font-semibold text-rose-700">Cancel</button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <div className="lg:sticky lg:top-6">{summaryPanel}</div>
        </div>
      </div>
    </RideMateLayout>
  );
}
