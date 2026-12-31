import { useContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, UserCheck } from 'lucide-react';
import BookingSteps from '../../components/booking/BookingSteps';
import FlightDetails from '../../components/booking/FlightDetails';
import FlightFields from '../../components/booking/FlightFields';
import JourneyFields, { TravelType } from '../../components/booking/JourneyFields';
import PassengerList from '../../components/booking/PassengerList';
import TrainFields from '../../components/booking/TrainFields';
import SuccessTick from '../../components/common/SuccessTick';
import { CheckRow } from '../../components/ridemate/ui';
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

const STEPS = [
  { id: 1, label: 'Journey details' },
  { id: 2, label: 'Passengers' },
  { id: 3, label: 'Review and submit' },
];
// What follows a request. Shown before and after it is sent, so nobody waits for a payment page.
const NEXT = [['We check fare and seats', 'Our team looks for the ticket you asked for.'], ['You receive a quotation', 'With the ticket price and our service charge. You can use a coupon.'], ['You accept and pay', 'Only then you pay, with Razorpay.'], ['Your ticket arrives', 'In My trips and by e-mail, with the PNR.']];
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

  const [step, setStep] = useState(1);
  const stepHeadingRef = useRef(null);

  const [journey, setJourney] = useState({
    travelType: initialTravelType,
    source: navState.origin || '',
    destination: navState.destination || '',
    journeyDate: navState.travelDate || '',
    returnDate: '',
    specialRequirements: '',
    bookingType: 'normal',
    trainNumberOrName: '',
    trainClass: '',
    boardingStation: '',
    flight: NEW_FLIGHT,
  });
  const [passengers, setPassengers] = useState(() =>
    Array.from({ length: initialCount }, () => ({ ...EMPTY_PASSENGER })),
  );
  const [journeyErrors, setJourneyErrors] = useState({});
  const [passengerErrors, setPassengerErrors] = useState({ list: '', items: [] });
  const [submitting, setSubmitting] = useState(false);
  const [submittedBooking, setSubmittedBooking] = useState(null);
  const userId = useContext(AuthContext)?.user?.id;
  const [recent, setRecent] = useState(() => getRecentRoutes(userId));
  const [saved, setSaved] = useState([]);
  const [keep, setKeep] = useState(false);
  useEffect(() => { let live = true; getSavedPassengers().then(({ data }) => { if (live) setSaved(data); }); return () => { live = false; }; }, []);

  const isTrain = journey.travelType === 'Train';
  const isFlight = journey.travelType === 'Flight';
  const todayIso = getTodayIST();

  function moveStep(nextStep) {
    setStep(nextStep);
    requestAnimationFrame(() => {
      stepHeadingRef.current?.focus();
    });
  }

  function handleJourneyChange(field, value) {
    setJourney((prev) => ({ ...prev, [field]: value }));
    if (journeyErrors[field]) {
      setJourneyErrors((prev) => ({ ...prev, [field]: '' }));
    }
  }

  function validateStep1() {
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

    if (isTrain) {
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
          <div className="flex flex-col items-center border-b border-dashed border-slate-300 p-6 text-center sm:p-8">
            <SuccessTick />
            <h1 className="mt-4 text-3xl font-bold text-ink">Booking request received</h1>
            <p className="mt-2 text-slate-600">{journey.source} to {journey.destination}, {formatDate(journey.journeyDate)}</p>
            <p className="mt-3 rounded-lg bg-slate-100 px-4 py-2 font-mono text-sm font-bold text-ink"><span className="sr-only">Your booking reference is </span>{submittedBooking.reference}</p>
          </div>
          <div className="space-y-5 p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-ink">What happens next</h2>
            <WhatFollows />
            <div className="flex flex-wrap gap-3 pt-1">
              {submittedBooking.bookingId ? <Link to={`/customer/bookings/${submittedBooking.bookingId}`} className="btn-primary">View booking details</Link> : null}
              <Link to="/customer/bookings" className="btn-secondary min-h-[44px]">Go to My trips</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-ink">New booking</h1>
        <p className="mt-1 text-sm text-slate-600">
          Complete your journey details, add passengers, and review before sending your request.
        </p>
      </div>

      {/* Step Indicator */}
      <BookingSteps steps={STEPS.map((s) => s.label)} current={step - 1} label="Booking progress" />

      <form onSubmit={handleSubmit} noValidate className="card-surface p-4 sm:p-6">
        {step === 1 ? (
          <div className="enter space-y-5">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-slate-900 focus:outline-none"
            >
              Journey details
            </h2>

            <TravelType value={journey.travelType} busOpen={busOpen} onChange={(v) => handleJourneyChange('travelType', v)} />
            <JourneyFields values={journey} errors={journeyErrors} today={todayIso} people={passengers.length} recent={recent} onChange={handleJourneyChange} onPeople={setPeople}
              onSwap={() => { setJourney((j) => ({ ...j, source: j.destination, destination: j.source })); setJourneyErrors((e) => ({ ...e, source: '', destination: '' })); }}
              onRecent={(r) => { setJourney((j) => ({ ...j, source: r.from, destination: r.to, travelType: r.type === 'Bus' && !busOpen ? j.travelType : r.type })); setJourneyErrors({}); }}
              onClearRecent={() => { clearRecentRoutes(userId); setRecent([]); }} />

            {isTrain ? (
              <TrainFields
                values={journey}
                errors={journeyErrors}
                onChange={handleJourneyChange}
              />
            ) : null}
            {isFlight ? <FlightFields values={journey.flight} onChange={handleJourneyChange} /> : null}

            <div>
              <label htmlFor="special-requirements" className="field-label">
                Special requirements (optional)
              </label>
              <textarea
                id="special-requirements"
                rows={3}
                value={journey.specialRequirements}
                onChange={(e) =>
                  handleJourneyChange('specialRequirements', e.target.value)
                }
                placeholder="Preferred timings, wheelchair assistance, or other notes"
                className="field-input"
              />
            </div>

            <div className="action-bar sm:!justify-end">
              <button
                type="button"
                onClick={() => {
                  if (validateStep1()) moveStep(2);
                }}
                className="btn-primary"
              >
                <span>Continue to passengers</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="enter space-y-6">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-slate-900 focus:outline-none"
            >
              Passenger details
            </h2>

            {saved.length ? (
              <div><h3 className="text-sm font-semibold text-ink">Saved passengers</h3>
                <ul className="mt-2 flex flex-wrap gap-2">{saved.map((p) => { const used = passengers.some((q) => q.fullName.trim().toLowerCase() === p.fullName.toLowerCase()); return <li key={p.id}><button type="button" disabled={used} onClick={() => handleSavedPassenger(p)} className="chip disabled:opacity-60">{used ? <UserCheck className="h-4 w-4" aria-hidden="true" /> : null}{p.fullName}, {p.age}</button></li>; })}</ul></div>
            ) : null}
            <PassengerList
              passengers={passengers}
              errors={passengerErrors}
              showBerthPreference={isTrain}
              onAdd={handleAddPassenger}
              onRemove={handleRemovePassenger}
              onChange={handlePassengerChange}
            />
            <CheckRow checked={keep} onChange={setKeep} label="Keep these passengers for my next booking" text="We store name, age, gender and berth wish in your account. Only you see the list, and you can delete it in your profile." />

            <div className="action-bar">
              <button
                type="button"
                onClick={() => moveStep(1)}
                className="btn-secondary"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateStep2()) moveStep(3);
                }}
                className="btn-primary"
              >
                <span>Review request</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="enter space-y-6">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-slate-900 focus:outline-none"
            >
              Review your booking request
            </h2>

            <dl className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Travel type</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {journey.travelType}
                </dd>
              </div>
              {isTrain ? (
                <>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Train</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {journey.trainNumberOrName} ({journey.trainClass})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Boarding station
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {journey.boardingStation}
                    </dd>
                  </div>
                </>
              ) : null}
              <div>
                <dt className="text-xs font-medium text-slate-500">Route</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {journey.source} to {journey.destination}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Journey date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDate(journey.journeyDate)}
                </dd>
              </div>
              {journey.returnDate ? (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Return date</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {formatDate(journey.returnDate)}
                  </dd>
                </div>
              ) : null}
              {journey.specialRequirements ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-slate-500">
                    Special requirements
                  </dt>
                  <dd className="mt-0.5 text-slate-800">
                    {journey.specialRequirements}
                  </dd>
                </div>
              ) : null}
            </dl>
            {isFlight ? <FlightDetails title="Flight details" rows={wishRows(journey.flight)} className="rounded-lg border border-slate-200 bg-slate-50 p-4" /> : null}

            <div className="rounded-xl border border-slate-200 p-4"><h3 className="mb-3 text-sm font-semibold text-ink">You pay nothing now. What happens next</h3><WhatFollows /></div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Passengers ({passengers.length})
              </h3>
              <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
                {passengers.map((p, idx) => (
                  <li
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span className="font-medium text-slate-900">{p.fullName}</span>
                    <span className="capitalize text-slate-600">
                      {p.age} yrs · {p.gender} · {p.passengerType}
                      {isTrain && p.berthPreference
                        ? ` · ${p.berthPreference}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="action-bar">
              <button
                type="button"
                onClick={() => moveStep(2)}
                disabled={submitting}
                className="btn-secondary"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary"
              >
                {submitting ? 'Sending request...' : 'Send booking request'}
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
