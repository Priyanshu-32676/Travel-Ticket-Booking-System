import { useContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronDown, RotateCcw, UserCheck } from 'lucide-react';
import FlightFields from '../../components/booking/FlightFields';
import JourneyFields, { TravelType } from '../../components/booking/JourneyFields';
import PassengerList from '../../components/booking/PassengerList';
import TrainFields from '../../components/booking/TrainFields';
import Done from '../../components/look/Done';
import Landscape from '../../components/look/Landscape';
import { BackButton, CheckRow, RouteLine, Steps, ask } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { createBookingRequest } from '../../services/bookingService';
import { getSavedPassengers, savePassengers } from '../../services/savedPassengerService';
import { NEW_FLIGHT, wishRows } from '../../utils/flight';
import { formatDate } from '../../utils/formatters';
import { getTodayIST } from '../../utils/istDate';
import { addRecentRoute, clearRecentRoutes, getRecentRoutes } from '../../utils/places';

const EMPTY_PASSENGER = {
  fullName: '',
  age: '',
  gender: '',
  passengerType: 'adult',
  berthPreference: 'No preference',
};

const stepsOf = (type) => ['Journey', type === 'Bus' ? 'Wishes' : type, 'Passengers', 'Review'];
// What is filled in stays in this tab until the request is sent: after a reload, a look at another page or a call.
const draftKey = (user) => `ticket_draft_v1_${user || 'anon'}`;
function readDraft(user) { try { const d = JSON.parse(sessionStorage.getItem(draftKey(user))); return d?.journey && Array.isArray(d.passengers) && d.passengers.length ? d : null; } catch { return null; } }
function dropDraft(user) { try { sessionStorage.removeItem(draftKey(user)); } catch { /* nothing to remove */ } }
const EMPTY_JOURNEY = { travelType: 'Train', source: '', destination: '', journeyDate: '', returnDate: '', specialRequirements: '', bookingType: 'normal', trainNumberOrName: '', trainClass: '', boardingStation: '', flight: NEW_FLIGHT };
// What follows a request. Shown before and after it is sent, so nobody waits for a payment page.
const NEXT = [['We check fare and seats', 'Our team looks for the ticket you asked for.'], ['You receive a quotation', 'With the ticket price and our service charge. You can use a coupon.'], ['You accept and pay', 'Only then you pay, with Razorpay.'], ['Your ticket arrives', 'Under Trips and by e-mail, with the PNR.']];
const isEmpty = (p) => !p.fullName.trim() && !String(p.age).trim();
function WhatFollows() {
  return <ol className="space-y-3">{NEXT.map(([title, text], i) => <li key={title} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white" aria-hidden="true">{i + 1}</span><span className="text-sm"><span className="block font-semibold text-ink">{title}</span><span className="text-slate-600">{text}</span></span></li>)}</ol>;
}

export default function NewBookingPage() {
  useDocumentTitle('New booking');
  const location = useLocation();
  const navState = location.state || {};
  const { settings } = useAgencySettings();
  const busOpen = settings?.busEnabled === true;

  const initialTravelType = navState.serviceType === 'train'
    ? 'Train'
    : navState.serviceType === 'bus'
      ? 'Bus'
      : 'Flight';

  const rawCount = Number(navState.passengers);
  const initialCount = Number.isInteger(rawCount) && rawCount > 0
    ? Math.min(rawCount, 9)
    : 1;

  const userId = useContext(AuthContext)?.user?.id;
  // The draft counts when this very page was open before, or when it is opened without a wish for another journey.
  const [draft] = useState(() => { const d = readDraft(userId); return d && (d.at === location.key || !(navState.serviceType || navState.origin || navState.destination)) ? d : null; });
  const [step, setStep] = useState(draft?.step ?? 1);
  const stepHeadingRef = useRef(null);

  const [journey, setJourney] = useState(draft?.journey ?? {
    ...EMPTY_JOURNEY, travelType: initialTravelType, source: navState.origin || '', destination: navState.destination || '', journeyDate: navState.travelDate || '',
  });
  const [passengers, setPassengers] = useState(() => draft?.passengers ??
    Array.from({ length: initialCount }, () => ({ ...EMPTY_PASSENGER })),
  );
  const [journeyErrors, setJourneyErrors] = useState({});
  const [passengerErrors, setPassengerErrors] = useState({ list: '', items: [] });
  const [submitting, setSubmitting] = useState(false);
  const [submittedBooking, setSubmittedBooking] = useState(null);
  const [recent, setRecent] = useState(() => getRecentRoutes(userId));
  const [saved, setSaved] = useState([]);
  const [keep, setKeep] = useState(false);
  useEffect(() => { let live = true; getSavedPassengers().then(({ data }) => { if (live) setSaved(data); }); return () => { live = false; }; }, []);

  useEffect(() => {
    if (submittedBooking) { dropDraft(userId); return; }
    try { sessionStorage.setItem(draftKey(userId), JSON.stringify({ at: location.key, step, journey, passengers })); } catch { /* storage is full or blocked */ }
  }, [userId, location.key, step, journey, passengers, submittedBooking]);
  const started = Boolean(journey.source || journey.destination || journey.journeyDate || passengers.some((p) => p.fullName));
  async function startAgain() {
    if (!await ask({ title: 'Start again?', text: 'Everything you filled in on this page is cleared. Requests you sent stay as they are.', confirm: 'Clear the form', danger: true })) return;
    setJourney((j) => ({ ...EMPTY_JOURNEY, travelType: j.travelType })); setPassengers([{ ...EMPTY_PASSENGER }]); setJourneyErrors({}); setPassengerErrors({ list: '', items: [] }); setStep(1);
  }

  const isTrain = journey.travelType === 'Train';
  const isFlight = journey.travelType === 'Flight';
  const todayIso = getTodayIST();

  function moveStep(nextStep) {
    setStep(nextStep);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      stepHeadingRef.current?.focus({ preventScroll: true });
    });
  }

  function handleJourneyChange(field, value) {
    // A station is no airport: what was picked from a list with a code goes when the kind of ticket changes.
    const keep = (place) => (field === 'travelType' && /\([A-Z0-9]{1,8}\)$/.test(place) ? '' : place);
    setJourney((prev) => (field === 'travelType' && value !== prev.travelType ? { ...prev, source: keep(prev.source), destination: keep(prev.destination), travelType: value } : { ...prev, [field]: value }));
    if (journeyErrors[field]) {
      setJourneyErrors((prev) => ({ ...prev, [field]: '' }));
    }
  }

  function validateStep1(withDetails = true) {
    const errors = {};
    if (!journey.travelType) errors.travelType = 'Select a travel type.';
    if (!journey.source.trim()) {
      errors.source = 'Enter the origin or departure city.';
    }
    if (!journey.destination.trim()) {
      errors.destination = 'Enter the destination.';
    } else if (journey.source.trim().toLowerCase() === journey.destination.trim().toLowerCase()) {
      errors.destination = 'From and to are the same place.';
    }
    if (!journey.journeyDate) {
      errors.journeyDate = 'Select a journey date.';
    } else if (journey.journeyDate < todayIso) {
      errors.journeyDate = 'Journey date cannot be in the past.';
    }

    if (
      journey.returnDate &&
      journey.journeyDate &&
      journey.returnDate < journey.journeyDate
    ) {
      errors.returnDate = 'Return date must be on or after the journey date.';
    }

    if (isTrain && withDetails) {
      if (!journey.trainNumberOrName.trim()) {
        errors.trainNumberOrName = 'Enter the train number or name.';
      }
      if (!journey.trainClass) {
        errors.trainClass = 'Select a train class.';
      }
      if (!journey.boardingStation.trim()) {
        errors.boardingStation = 'Enter the boarding station.';
      }
    }

    setJourneyErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function validateStep2() {
    const itemErrors = passengers.map((p) => {
      const err = {};
      if (!p.fullName.trim()) err.fullName = 'Required';
      const numericAge = Number(p.age);
      if (
        !p.age.toString().trim() ||
        !Number.isInteger(numericAge) ||
        numericAge <= 0 ||
        numericAge > 120
      ) {
        err.age = 'Enter age (1-120)';
      }
      if (!p.gender) err.gender = 'Required';
      if (!p.passengerType) err.passengerType = 'Required';
      return err;
    });

    let listError = '';
    if (passengers.length === 0) {
      listError = 'Add at least one passenger.';
    }

    setPassengerErrors({ list: listError, items: itemErrors });
    return !listError && itemErrors.every((item) => Object.keys(item).length === 0);
  }

  function setPeople(n) {
    setPassengers((prev) => {
      const next = [...prev];
      while (next.length < n) next.push({ ...EMPTY_PASSENGER });
      // Places without a name go first, so nobody who was entered is lost while an empty place is left.
      while (next.length > n) { const empty = next.findLastIndex(isEmpty); next.splice(empty < 0 ? next.length - 1 : empty, 1); }
      return next;
    });
    setPassengerErrors({ list: '', items: [] });
  }
  // A saved person fills the first empty place, or gets a new one.
  function handleSavedPassenger({ id: _id, ...person }) {
    setPassengers((prev) => { const i = prev.findIndex(isEmpty); return i < 0 ? [...prev, person] : prev.map((p, n) => (n === i ? person : p)); });
    setPassengerErrors({ list: '', items: [] });
  }

  function handleAddPassenger() {
    setPassengers((prev) => [...prev, { ...EMPTY_PASSENGER }]);
  }

  function handleRemovePassenger(index) {
    setPassengers((prev) => prev.filter((_, idx) => idx !== index));
    setPassengerErrors({ list: '', items: [] });
  }

  function handlePassengerChange(index, field, value) {
    setPassengers((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
    if (passengerErrors.items?.[index]?.[field]) {
      setPassengerErrors((prev) => ({
        ...prev,
        items: prev.items.map((err, idx) =>
          idx === index ? { ...err, [field]: '' } : err
        ),
      }));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    if (!validateStep1() || !validateStep2()) return;

    setSubmitting(true);
    const { data, error } = await createBookingRequest({
      journey,
      passengers,
    });
    setSubmitting(false);

    if (error || !data?.reference) {
      toast.error(error || 'Unable to submit booking request right now.');
      return;
    }

    addRecentRoute(userId, { type: journey.travelType, from: journey.source.trim(), to: journey.destination.trim() });
    if (keep) savePassengers(passengers, saved).then((r) => { if (r.error) toast.error(r.error); }).catch(() => {});
    setSubmittedBooking(data);
    toast.success('Booking request submitted.');
  }

  // Buses are "coming soon" until a Super Admin opens them. The database refuses the request as well.
  if (initialTravelType === 'Bus' && settings && !busOpen) return <Navigate to="/bus" replace />;

  if (submittedBooking) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card-surface overflow-hidden">
          <Done type={journey.travelType.toLowerCase()} title="Booking request received">
            <p className="mt-2 text-slate-600">{journey.source} to {journey.destination}, {formatDate(journey.journeyDate)}</p>
            <p className="mt-3 rounded-lg bg-slate-100 px-4 py-2 font-mono text-sm font-bold text-ink"><span className="sr-only">Your booking reference is </span>{submittedBooking.reference}</p>
          </Done>
          <div className="space-y-5 p-5 pt-0 sm:p-8 sm:pt-0">
            <h2 className="text-lg font-semibold text-ink">What happens next</h2>
            <WhatFollows />
            <div className="flex flex-wrap gap-3 pt-1">
              {submittedBooking.bookingId ? <Link to={`/customer/bookings/${submittedBooking.bookingId}`} className="btn-primary">View booking details</Link> : null}
              <Link to="/customer/bookings" className="btn-secondary min-h-[44px]">Go to my trips</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const edit = (n, what) => <button type="button" onClick={() => moveStep(n)} className="more-link">Edit<span className="sr-only"> {what}</span></button>;
  const fact = (k, v, wide) => <div key={k} className={wide ? 'col-span-2' : ''}><dt className="text-slate-500">{k}</dt><dd className="break-words font-semibold text-ink">{v}</dd></div>;
  const heading = (text) => <h2 ref={stepHeadingRef} tabIndex={-1} className="rm-h2 focus:outline-none">{text}</h2>;
  const details = isTrain ? 'Your train' : isFlight ? 'Your flight' : 'Your wishes';
  return (
    <div className="form-page mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-x-6">
      <div className="flex items-end justify-between gap-3 max-md:hidden lg:col-span-2">
        <div><h1 className="page-title">Book a ticket</h1><p className="mb-6 mt-1 text-slate-600">Send a request. We check the seats and the fare, and you pay only after you accept our price.</p></div>
        {started ? <button type="button" onClick={startAgain} className="rm-chip press mb-6 shrink-0"><RotateCcw className="h-4 w-4" aria-hidden="true" />Start again</button> : null}
      </div>
      <div className="lg:col-span-2"><Steps steps={stepsOf(journey.travelType)} current={step} onGo={moveStep} /></div>

      <form onSubmit={handleSubmit} noValidate className="form-grid grid grid-cols-1 content-start gap-4">
        {step === 1 ? (
          <div key="1" className="step-in card-surface space-y-4 p-3.5 sm:p-6">
            {heading('Where do you want to go?')}
            <TravelType value={journey.travelType} busOpen={busOpen} onChange={(v) => handleJourneyChange('travelType', v)} />
            <JourneyFields values={journey} errors={journeyErrors} today={todayIso} people={passengers.length} recent={recent} onChange={handleJourneyChange} onPeople={setPeople}
              onSwap={() => { setJourney((j) => ({ ...j, source: j.destination, destination: j.source })); setJourneyErrors((e) => ({ ...e, source: '', destination: '' })); }}
              onRecent={(r) => { setJourney((j) => ({ ...j, source: r.from, destination: r.to, travelType: r.type === 'Bus' && !busOpen ? j.travelType : r.type })); setJourneyErrors({}); }}
              onClearRecent={() => { clearRecentRoutes(userId); setRecent([]); }} />
          </div>
        ) : null}

        {step === 2 ? (
          <div key="2" className="step-in card-surface space-y-5 p-4 sm:p-6">
            {heading(details)}
            {isTrain ? <TrainFields values={journey} errors={journeyErrors} onChange={handleJourneyChange} /> : null}
            {isFlight ? <FlightFields values={journey.flight} onChange={handleJourneyChange} /> : null}
            <details className="rm-more rm-fold border-t border-slate-100 pt-1" open={Boolean(journey.specialRequirements) || undefined}>
              <summary className="flex min-h-[48px] items-center justify-between text-[15px] font-bold text-ink">Add a wish or a note<ChevronDown className="h-5 w-5 text-slate-500 transition-transform" aria-hidden="true" /></summary>
              <label htmlFor="special-requirements" className="sr-only">Special requirements (optional)</label>
              <textarea id="special-requirements" rows={3} value={journey.specialRequirements} onChange={(e) => handleJourneyChange('specialRequirements', e.target.value)} placeholder="Preferred timings, wheelchair assistance, or other notes" className="field-input" />
            </details>
          </div>
        ) : null}

        {step === 3 ? (
          <div key="3" className="step-in card-surface space-y-5 p-4 sm:p-6">
            {heading('Who travels?')}
            {saved.length ? (
              <div><h3 className="text-sm font-semibold text-slate-600">Saved passengers</h3>
                <ul className="mt-2 flex flex-wrap gap-2">{saved.map((p) => { const used = passengers.some((q) => q.fullName.trim().toLowerCase() === p.fullName.toLowerCase()); return <li key={p.id}><button type="button" disabled={used} onClick={() => handleSavedPassenger(p)} className="rm-chip press disabled:opacity-60">{used ? <UserCheck className="h-4 w-4" aria-hidden="true" /> : null}{p.fullName}, {p.age}</button></li>; })}</ul></div>
            ) : null}
            <PassengerList passengers={passengers} errors={passengerErrors} showBerthPreference={isTrain} onAdd={handleAddPassenger} onRemove={handleRemovePassenger} onChange={handlePassengerChange} />
            <CheckRow checked={keep} onChange={setKeep} label="Keep these passengers for my next booking" text="We store name, age, gender and berth wish in your account. Only you see the list, and you can delete it in your profile." />
          </div>
        ) : null}

        {step === 4 ? (
          <div key="4" className="step-in space-y-4">
            <div className="card-surface p-4 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">{heading('Check your request')}{edit(1, 'journey')}</div>
              <RouteLine from={journey.source} to={journey.destination} />
              <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-slate-100 pt-4 text-sm">
                {fact('Travel type', journey.travelType)}{fact('Journey date', formatDate(journey.journeyDate))}
                {journey.returnDate ? fact('Return date', formatDate(journey.returnDate)) : null}
              </dl>
              {isTrain || isFlight || journey.specialRequirements ? <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-1 flex items-center justify-between"><h3 className="text-[15px] font-bold text-ink">{details}</h3>{edit(2, details.toLowerCase())}</div>
                <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
                  {isTrain ? <>{fact('Train', `${journey.trainNumberOrName} (${journey.trainClass})`)}{fact('Boarding station', journey.boardingStation)}</> : null}
                  {isFlight ? wishRows(journey.flight).map(([k, v]) => fact(k, v)) : null}
                  {journey.specialRequirements ? fact('Special requirements', journey.specialRequirements, true) : null}
                </dl></div> : null}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between"><h3 className="text-[15px] font-bold text-ink">Passengers ({passengers.length})</h3>{edit(3, 'passengers')}</div>
                <ul className="divide-y divide-slate-100">{passengers.map((p, idx) => (
                  <li key={idx} className="py-2.5 text-sm"><span className="block font-semibold text-ink">{p.fullName}</span>
                    <span className="text-slate-600">{p.age} yrs, <span className="capitalize">{p.gender}, {p.passengerType}</span>{isTrain && p.berthPreference ? `, ${p.berthPreference}` : ''}</span></li>))}</ul></div>
            </div>
            <div className="card-surface p-4 sm:p-6"><h3 className="rm-h2 mb-4">You pay nothing now. What happens next</h3><WhatFollows /></div>
          </div>
        ) : null}

        <div className="action-bar !mt-0 max-sm:row-start-3">
          {step > 1 ? <BackButton disabled={submitting} onClick={() => moveStep(step - 1)} /> : null}
          {step === 1 ? <button key="a" type="button" onClick={() => { if (validateStep1(false)) moveStep(2); }} className="btn-primary">Continue</button> : null}
          {step === 2 ? <button key="b" type="button" onClick={() => { if (validateStep1()) moveStep(3); }} className="btn-primary">Continue to passengers</button> : null}
          {step === 3 ? <button key="c" type="button" onClick={() => { if (validateStep2()) moveStep(4); }} className="btn-primary">Review request</button> : null}
          {step === 4 ? <button key="d" type="submit" disabled={submitting} className="btn-primary">{submitting ? 'Sending request...' : 'Send booking request'}</button> : null}
        </div>
      </form>
      <aside className="v-ahead max-lg:hidden" aria-label="How a booking works">
        <Landscape type={journey.travelType.toLowerCase()} />
        <div className="p-5">
          {journey.source && journey.destination ? <div className="mb-5"><RouteLine from={journey.source} to={journey.destination} /></div> : null}
          {step < 4 ? <WhatFollows /> : <p className="!p-0">You can still change everything above.</p>}
        </div>
      </aside>
    </div>
  );
}
