import { Suspense, lazy, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, MapPinned, Pencil } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import RideAudience, { useMyCommunities } from '../../components/ridemate/RideAudience';
import RideClosed from '../../components/ridemate/RideClosed';
import RideLocationSelector from '../../components/ridemate/RideLocationSelector';
import RideRequestCard, { requestStatus } from '../../components/ridemate/RideRequestCard';
import RideSavedRoutes from '../../components/ridemate/RideSavedRoutes';
import { useRide } from '../../components/ridemate/rideContext';
import DayPicker from '../../components/common/DayPicker';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { BackButton, Button, Card, CheckRow, Counter, Failed, Field, Notice, PageTitle, PlacePair, RouteLine, Skeleton, Steps, useLoad } from '../../components/ridemate/ui';
import { createPassengerRideRequest, getMyPassengerRideRequests, getMyRideInvites } from '../../services/rideService';
import { LUGGAGE_LABELS, formatDuration, formatKm } from '../../utils/rideFormat';
import { formatISTDateTime, getDefaultFutureIST, isDepartureInPastIST, isSameLocation, istIso } from '../../utils/rideOffer';

const RideRouteMap = lazy(() => import('../../components/ridemate/RideRouteMap'));

const STEPS = ['Journey', 'Schedule', 'Preferences', 'Review'];
const VEHICLES = { any: 'Any vehicle', motorcycle: 'Motorcycle', scooter: 'Scooter', car: 'Car' };
const FLEX = { 60: '1 hour', 120: '2 hours', 180: '3 hours' };
const EMPTY = { pickup: null, destination: null, date: '', time: '', flex: 60, seats: 1, vehicle: 'any', walk: 1000, luggage: 'small', notes: '', community: '' };

function startingForm(key, chosen) {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* an unreadable draft is ignored */ }
  const soon = getDefaultFutureIST(60);
  const form = { ...EMPTY, date: soon.date, time: soon.time, ...saved };
  for (const [from, to] of [['pickup', 'pickup'], ['destination', 'destination'], ['journeyDate', 'date'], ['preferredTime', 'time'], ['requiredSeats', 'seats']]) if (chosen[from]) form[to] = chosen[from];
  return form;
}

export default function RideMateRequestPage() {
  const userId = useContext(AuthContext)?.user?.id;
  const { flags } = useRide();
  const draftKey = `ridemate_request_draft_v2_${userId || 'anon'}`;
  const chosen = useLocation().state ?? {};
  const [form, setForm] = useState(() => startingForm(draftKey, chosen));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const [step, setStep] = useState(1);
  const [route, setRoute] = useState({});
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentId, setSentId] = useState('');
  const phone = useMedia(PHONE);
  const [ask, setAsk] = useState({ pickup: 0, destination: 0 }); // on a phone the next empty place opens by itself
  const choose = (key, other) => (place) => { set({ [key]: place }); if (phone && place && !form[other]) setAsk((n) => ({ ...n, [other]: n[other] + 1 })); };
  const top = useRef(null);
  const communities = useMyCommunities();
  const { hash } = useLocation();
  const mine = useLoad(useCallback(async () => {
    const [q, v] = await Promise.all([getMyPassengerRideRequests(), getMyRideInvites()]);
    return { data: { requests: q.data, invites: v?.data ?? [] }, error: q.error };
  }, []));

  useEffect(() => { try { sessionStorage.setItem(draftKey, JSON.stringify(form)); } catch { /* storage is full or blocked */ } }, [draftKey, form]);
  // A notice opens this page at the request it is about.
  useEffect(() => { if (hash && mine.data) document.getElementById(hash.slice(1))?.scrollIntoView?.(); }, [hash, mine.data]);
  const { pickup, destination, seats } = form;
  const vehicle = seats > 1 && ['motorcycle', 'scooter'].includes(form.vehicle) ? 'any' : form.vehicle;
  const goodPlaces = Boolean(pickup?.latitude != null && destination?.latitude != null && !isSameLocation(pickup, destination));

  function go(next) { setError(''); setStep(next); top.current?.scrollIntoView?.({ block: 'start' }); }
  function problem(upTo) {
    if (!pickup?.latitude || !destination?.latitude) return 'Please select both pickup and destination locations.';
    if (isSameLocation(pickup, destination)) return 'Pickup and destination must be different.';
    if (upTo >= 2 && isDepartureInPastIST(form.date, form.time)) return 'The departure must be in the future (IST).';
    return '';
  }
  function next() {
    const wrong = problem(step);
    if (wrong) setError(wrong);
    else go(step + 1);
  }
  async function submit() {
    const wrong = problem(3) || (agreed ? '' : 'Please confirm the last point before you send the request.');
    if (wrong || busy) { setError(wrong); return; }
    setBusy(true);
    setError('');
    const { data, error: failed } = await createPassengerRideRequest({ pickup, destination, desiredDepartureAt: istIso(form.date, form.time), requiredSeats: seats, flexMinutes: form.flex, vehicle: vehicle === 'any' ? null : vehicle, maxWalkingMeters: form.walk, luggage: form.luggage, notes: form.notes, communityId: communities.some((c) => c.id === form.community) ? form.community : null });
    if (failed) { setBusy(false); setError(failed); return; }
    await mine.reload();
    setBusy(false);
    setSentId(data?.request_id);
    try { sessionStorage.removeItem(draftKey); } catch { /* nothing to remove */ }
    top.current?.scrollIntoView?.({ block: 'start' });
  }
  function another() {
    const soon = getDefaultFutureIST(60);
    setForm({ ...EMPTY, date: soon.date, time: soon.time });
    setSentId(''); setAgreed(false); go(1);
  }

  if (flags && !flags.public_rides_enabled) return <RideClosed paused={flags.maintenance_mode ? 'maintenance' : ''} />;
  const requests = mine.data?.requests ?? [];
  const card = (q) => <li key={q.id} id={`request-${q.id}`} className="scroll-mt-24"><RideRequestCard request={q} invites={(mine.data?.invites ?? []).filter((v) => v.request_id === q.id)} onChange={mine.reload} /></li>;
  const open = requests.filter((q) => requestStatus(q) === 'OPEN' && q.id !== sentId);
  const ended = requests.filter((q) => requestStatus(q) !== 'OPEN' && q.id !== sentId).slice(0, 5);
  const sent = requests.find((q) => q.id === sentId);
  if (flags?.passenger_requests_enabled === false && !sentId) return <><RideClosed paused="requests" />{open.length ? <section className="mx-auto mt-8 max-w-2xl"><h2 className="rm-h2 mb-3">Your open requests</h2><ul className="space-y-4">{open.map(card)}</ul></section> : null}</>;

  const rows = [['When', `${formatISTDateTime(form.date, form.time)}, up to ${FLEX[form.flex]} earlier or later`, 2], ['Seats', seats, 2], ['Vehicle', VEHICLES[vehicle], 3], ['Luggage', LUGGAGE_LABELS[form.luggage], 3], ['Walk to the pickup', `Up to ${formatKm(form.walk)}`, 3]];
  return (
    <div ref={top} className={sentId ? '' : 'form-page scroll-mt-20'}>
      {sentId ? (
        <section className="mx-auto mb-8 max-w-2xl">
          <div className="mb-5 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
            <h1 className="rm-h1 mt-3">Ride request submitted</h1>
            <p className="mx-auto mt-2 max-w-lg text-slate-700">Drivers going your way see your first name, your time and how far you are from their route. They cannot see your places. We tell you here when a driver offers a seat.</p>
          </div>
          {sent ? <ul>{card(sent)}</ul> : null}
          <div className="mt-5 flex flex-wrap justify-center gap-3"><Button variant="secondary" onClick={another}>Send another request</Button><Button variant="secondary" to="/customer/ridemate/find" state={{ pickup, destination, journeyDate: form.date, preferredTime: form.time, requiredSeats: seats }}>Search rides now</Button></div>
        </section>
      ) : (
        <>
          <PageTitle title="Request a ride" text="Tell drivers where you want to go. They can offer you a seat." className={step > 1 ? 'max-md:hidden' : ''} />
          <Steps steps={STEPS} current={step} onGo={go} />
          <div className="form-grid grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-5">
            <Card key={step} className="step-in space-y-5 lg:col-span-7">
              {step === 1 ? (
                <>
                  <h2 className="rm-h2">Your journey</h2>
                  <PlacePair plain={!phone} onSwap={() => set({ pickup: destination, destination: pickup })}>
                    <RideLocationSelector bare={phone} ask={ask.pickup} value={pickup} onChange={choose('pickup', 'destination')} placeholder="Where do you start?" ariaLabel="Pickup location" />
                    <RideLocationSelector bare={phone} ask={ask.destination} value={destination} onChange={choose('destination', 'pickup')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
                  </PlacePair>
                  <RideSavedRoutes signedIn={Boolean(userId)} onPick={(r) => set({ pickup: r.from, destination: r.to })} />
                </>
              ) : null}
              {step === 2 ? (
                <>
                  <h2 className="rm-h2">Schedule &amp; seats</h2>
                  <DayPicker value={form.date} min={getDefaultFutureIST(0).date} onChange={(date) => set({ date })} />
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    <label className="flex min-h-[64px] items-center justify-between gap-4 text-[15px] font-bold text-ink"><span>Leave at<span className="block text-sm font-normal text-slate-500">Indian time (IST)</span></span><input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} className="rm-input !w-40 !text-base font-bold" /></label>
                    <label className="flex min-h-[64px] items-center justify-between gap-4 text-[15px] font-bold text-ink">Earlier or later by<select value={form.flex} onChange={(e) => set({ flex: Number(e.target.value) })} className="rm-input !w-40 shrink-0">{Object.entries(FLEX).map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select></label>
                    <div className="pt-4"><Counter label="Seats you need" name="seats" value={seats} max={6} onChange={(n) => set({ seats: n })} /></div>
                  </div>
                </>
              ) : null}
              {step === 3 ? (
                <>
                  <h2 className="rm-h2">Passenger preferences</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Vehicle" hint={seats > 1 ? 'Bikes and scooters carry one passenger.' : ''}><select value={vehicle} onChange={(e) => set({ vehicle: e.target.value })} className="rm-input">{Object.entries(VEHICLES).map(([v, l]) => <option key={v} value={v} disabled={seats > 1 && ['motorcycle', 'scooter'].includes(v)}>{l}</option>)}</select></Field>
                    <Field label="Longest walk to the pickup"><select value={form.walk} onChange={(e) => set({ walk: Number(e.target.value) })} className="rm-input">{[500, 1000, 2000, 5000].map((m) => <option key={m} value={m}>Up to {formatKm(m)}</option>)}</select></Field>
                    <Field label="Your luggage"><select value={form.luggage} onChange={(e) => set({ luggage: e.target.value })} className="rm-input">{Object.entries(LUGGAGE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
                  </div>
                  <RideAudience communities={communities} value={form.community} onChange={(community) => set({ community })} label="Who can see this request" />
                  <Field label="Note for drivers (optional)" hint="Do not write your phone number or address."><textarea rows={3} maxLength={300} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className="rm-input" /></Field>
                </>
              ) : null}
              {step === 4 ? (
                <>
                  <h2 className="rm-h2">Review &amp; submit request</h2>
                  <div className="flex items-start justify-between gap-3"><RouteLine from={pickup?.displayName} to={destination?.displayName} className="min-w-0 flex-1" /><Button variant="quiet" small icon={Pencil} onClick={() => go(1)}>Edit<span className="sr-only"> journey</span></Button></div>
                  <dl className="divide-y divide-slate-100 border-y border-slate-100 text-sm">
                    {rows.map(([k, v, at]) => <div key={k} className="flex items-center gap-3 py-2"><dt className="w-28 shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 flex-1 font-semibold text-ink">{v}</dd><Button variant="quiet" small onClick={() => go(at)}>Edit<span className="sr-only"> {k}</span></Button></div>)}
                  </dl>
                  <CheckRow checked={agreed} onChange={setAgreed} label="I want to share a trip, not hire a taxi" text="I will check the driver, the vehicle and the number plate before I get in." />
                </>
              ) : null}
              {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
            </Card>
            <aside aria-label="Your journey on the map" className={`lg:sticky lg:top-36 lg:col-span-5 lg:row-span-2 ${[1, 4].includes(step) ? '' : 'max-lg:hidden'}`}>
              {goodPlaces ? (
                <Suspense fallback={<Skeleton n={1} className="h-72" />}><RideRouteMap pickup={pickup} destination={destination} onRouteStateChange={setRoute} summary={false} className="h-52 sm:h-72" /></Suspense>
              ) : <p className="flex items-center gap-3 rounded-2xl bg-slate-100 p-4 text-sm text-slate-600"><MapPinned className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />Your road, its length and the time appear here when both places are known.</p>}
              {goodPlaces && route.routeStatus === 'success' ? <p className="mt-2 text-sm text-slate-700"><strong className="text-ink">{formatKm(route.distanceMeters)}</strong> by road, about <strong className="text-ink">{formatDuration(route.durationSeconds)}</strong></p> : null}
            </aside>
            <div className={`action-bar lg:col-span-7 lg:!mt-0 ${step === 1 && (open.length || ended.length) ? 'is-loose' : ''}`}>
              {step > 1 ? <BackButton disabled={busy} onClick={() => go(step - 1)} /> : null}
              {step < 4 ? <Button className="flex-1 sm:min-w-[240px] sm:flex-none" onClick={next}>{['Continue to schedule', 'Continue to preferences', 'Review request'][step - 1]}</Button> : <Button className="flex-1 sm:min-w-[240px] sm:flex-none" busy={busy} disabled={!agreed} onClick={submit}>{busy ? 'Sending…' : 'Submit ride request'}</Button>}
            </div>
          </div>
        </>
      )}

      {mine.error ? <div className="mt-8"><Failed message={mine.error} onRetry={mine.reload} /></div> : null}
      {open.length && (sentId || step === 1) ? <section className="mt-8"><h2 className="rm-h2 mb-3">Your open requests</h2><ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{open.map(card)}</ul></section> : null}
      {ended.length && (sentId || step === 1) ? <section className="mt-8"><h2 className="rm-h2 mb-3">Earlier requests</h2><ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{ended.map(card)}</ul></section> : null}
    </div>
  );
}
