import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import PassengerList from '../../components/booking/PassengerList';
import TrainFields from '../../components/booking/TrainFields';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { createBookingRequest } from '../../services/bookingService';
import { formatDate } from '../../utils/formatters';
import { getTodayIST } from '../../utils/istDate';

const TRAVEL_TYPES = [
  { value: 'Flight', label: 'Flight' },
  { value: 'Train', label: 'Train' },
  { value: 'Bus', label: 'Bus' },
];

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

export default function NewBookingPage() {
  useDocumentTitle('New booking');
  const { settings } = useAgencySettings();
  const location = useLocation();
  const navState = location.state || {};

  const maxTatkalPassengers = Number(settings?.tatkalMaxPassengers) || 4;
  const initialTravelType = navState.serviceType === 'train'
    ? 'Train'
    : navState.serviceType === 'bus'
      ? 'Bus'
      : 'Flight';

  const initialBookingType = initialTravelType === 'Train' && navState.bookingType === 'tatkal' ? 'tatkal' : 'normal';
  const rawCount = Number(navState.passengers);
  const initialCount = Number.isInteger(rawCount) && rawCount > 0
    ? Math.min(rawCount, initialBookingType === 'tatkal' ? maxTatkalPassengers : 9)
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
    bookingType: initialBookingType,
    trainNumberOrName: '',
    trainClass: '',
    boardingStation: '',
  });
  const [passengers, setPassengers] = useState(() =>
    Array.from({ length: initialCount }, () => ({ ...EMPTY_PASSENGER })),
  );
  const [journeyErrors, setJourneyErrors] = useState({});
  const [passengerErrors, setPassengerErrors] = useState({ list: '', items: [] });
  const [submitting, setSubmitting] = useState(false);
  const [submittedBooking, setSubmittedBooking] = useState(null);

  const isTrain = journey.travelType === 'Train';
  const isTatkal = isTrain && journey.bookingType === 'tatkal';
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
    } else if (isTatkal && passengers.length > maxTatkalPassengers) {
      listError = `Tatkal requests allow at most ${maxTatkalPassengers} passengers.`;
    }

    setPassengerErrors({ list: listError, items: itemErrors });
    return !listError && itemErrors.every((item) => Object.keys(item).length === 0);
  }

  function handleAddPassenger() {
    if (isTatkal && passengers.length >= maxTatkalPassengers) return;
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

    setSubmittedBooking(data);
    toast.success('Booking request submitted.');
  }

  if (submittedBooking) {
    return (
      <div className="max-w-2xl">
        <div className="card-surface space-y-4 p-6 sm:p-8">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-bold text-slate-900">
              Booking request received
            </h1>
          </div>
          <p className="text-sm text-slate-600">
            Your booking reference is{' '}
            <span className="font-semibold text-slate-900">
              {submittedBooking.reference}
            </span>
            .
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            {submittedBooking.bookingId ? (
              <Link
                to={`/customer/bookings/${submittedBooking.bookingId}`}
                className="btn-primary"
              >
                View booking details
              </Link>
            ) : null}
            <Link to="/customer/bookings" className="btn-secondary">
              Go to My bookings
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">New booking</h1>
        <p className="mt-1 text-sm text-slate-600">
          Complete your journey details, add passengers, and review before sending your request.
        </p>
      </div>

      {/* Step Indicator */}
      <nav aria-label="Booking progress">
        <ol className="grid gap-2 sm:grid-cols-3">
          {STEPS.map((item) => {
            const active = item.id === step;
            const done = item.id < step;
            return (
              <li
                key={item.id}
                aria-current={active ? 'step' : undefined}
                className={`rounded-md border px-3 py-2 text-xs font-medium ${
                  active
                    ? 'border-brand-800 bg-brand-50 text-brand-900'
                    : done
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                Step {item.id}: {item.label}
              </li>
            );
          })}
        </ol>
      </nav>

      <form onSubmit={handleSubmit} noValidate className="card-surface p-6">
        {step === 1 ? (
          <div className="space-y-5">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-slate-900 focus:outline-none"
            >
              Journey details
            </h2>

            <div>
              <label htmlFor="travel-type" className="field-label">
                Travel type <span aria-hidden="true">*</span>
              </label>
              <select
                id="travel-type"
                value={journey.travelType}
                onChange={(e) => handleJourneyChange('travelType', e.target.value)}
                className="field-input"
              >
                {TRAVEL_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {isTrain ? (
              <TrainFields
                values={journey}
                errors={journeyErrors}
                onChange={handleJourneyChange}
              />
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="booking-source" className="field-label">
                  From <span aria-hidden="true">*</span>
                </label>
                <input
                  id="booking-source"
                  type="text"
                  required
                  value={journey.source}
                  onChange={(e) => handleJourneyChange('source', e.target.value)}
                  aria-invalid={journeyErrors.source ? 'true' : undefined}
                  aria-describedby={
                    journeyErrors.source ? 'booking-source-error' : undefined
                  }
                  className="field-input"
                />
                {journeyErrors.source ? (
                  <p id="booking-source-error" className="field-error" role="alert">
                    {journeyErrors.source}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="booking-destination" className="field-label">
                  To <span aria-hidden="true">*</span>
                </label>
                <input
                  id="booking-destination"
                  type="text"
                  required
                  value={journey.destination}
                  onChange={(e) => handleJourneyChange('destination', e.target.value)}
                  aria-invalid={journeyErrors.destination ? 'true' : undefined}
                  aria-describedby={
                    journeyErrors.destination ? 'booking-destination-error' : undefined
                  }
                  className="field-input"
                />
                {journeyErrors.destination ? (
                  <p id="booking-destination-error" className="field-error" role="alert">
                    {journeyErrors.destination}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="journey-date" className="field-label">
                  Journey date <span aria-hidden="true">*</span>
                </label>
                <input
                  id="journey-date"
                  type="date"
                  min={todayIso}
                  required
                  value={journey.journeyDate}
                  onChange={(e) => handleJourneyChange('journeyDate', e.target.value)}
                  aria-invalid={journeyErrors.journeyDate ? 'true' : undefined}
                  aria-describedby={
                    journeyErrors.journeyDate ? 'journey-date-error' : undefined
                  }
                  className="field-input"
                />
                {journeyErrors.journeyDate ? (
                  <p id="journey-date-error" className="field-error" role="alert">
                    {journeyErrors.journeyDate}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="return-date" className="field-label">
                  Return date (optional)
                </label>
                <input
                  id="return-date"
                  type="date"
                  min={journey.journeyDate || todayIso}
                  value={journey.returnDate}
                  onChange={(e) => handleJourneyChange('returnDate', e.target.value)}
                  aria-invalid={journeyErrors.returnDate ? 'true' : undefined}
                  aria-describedby={
                    journeyErrors.returnDate ? 'return-date-error' : undefined
                  }
                  className="field-input"
                />
                {journeyErrors.returnDate ? (
                  <p id="return-date-error" className="field-error" role="alert">
                    {journeyErrors.returnDate}
                  </p>
                ) : null}
              </div>
            </div>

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

            <div className="flex justify-end">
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
          <div className="space-y-6">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-slate-900 focus:outline-none"
            >
              Passenger details
            </h2>

            <PassengerList
              passengers={passengers}
              errors={passengerErrors}
              maxPassengers={isTatkal ? maxTatkalPassengers : undefined}
              showBerthPreference={isTrain}
              onAdd={handleAddPassenger}
              onRemove={handleRemovePassenger}
              onChange={handlePassengerChange}
            />

            <div className="flex flex-wrap justify-between gap-3">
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
          <div className="space-y-6">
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
                  {isTrain ? ` (${journey.bookingType})` : ''}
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

            <div className="flex flex-wrap justify-between gap-3">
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
