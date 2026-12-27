import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import PassengerList from '../../components/booking/PassengerList';
import TrainFields from '../../components/booking/TrainFields';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { createBookingRequest } from '../../services/bookingService';
import { formatDate } from '../../utils/formatters';

const TRAVEL_TYPES = [
  { value: 'train', label: 'Train' },
  { value: 'flight', label: 'Flight' },
  { value: 'bus', label: 'Bus' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'other', label: 'Other travel assistance' },
];

const EMPTY_PASSENGER = {
  fullName: '',
  age: '',
  gender: '',
  passengerType: 'Adult',
};

const STEPS = [
  { id: 1, label: 'Journey details' },
  { id: 2, label: 'Passengers' },
  { id: 3, label: 'Review and submit' },
];

export default function NewBookingPage() {
  useDocumentTitle('New booking');
  const { settings } = useAgencySettings();

  const maxTatkalPassengers = Number(settings?.tatkalMaxPassengers) || 4;
  const tatkalCutOffLabel = settings?.tatkalCustomerCutOffLabel || '';

  const [step, setStep] = useState(1);
  const stepHeadingRef = useRef(null);

  const [journey, setJourney] = useState({
    travelType: 'train',
    source: '',
    destination: '',
    journeyDate: '',
    returnDate: '',
    specialRequirements: '',
    bookingType: 'normal',
    trainNumberOrName: '',
    trainClass: '',
    boardingStation: '',
    berthPreference: 'No preference',
  });
  const [passengers, setPassengers] = useState([{ ...EMPTY_PASSENGER }]);
  const [journeyErrors, setJourneyErrors] = useState({});
  const [passengerErrors, setPassengerErrors] = useState({ list: '', items: [] });
  const [submitting, setSubmitting] = useState(false);
  const [submittedReference, setSubmittedReference] = useState('');

  const isTrain = journey.travelType === 'train';
  const isTatkal = isTrain && journey.bookingType === 'tatkal';
  const todayIso = new Date().toISOString().split('T')[0];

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
    if (journey.travelType !== 'hotel' && !journey.source.trim()) {
      errors.source = 'Enter the origin or departure city.';
    }
    if (!journey.destination.trim()) {
      errors.destination =
        journey.travelType === 'hotel'
          ? 'Enter the hotel city or location.'
          : 'Enter the destination.';
    }
    if (!journey.journeyDate) {
      errors.journeyDate = 'Select a journey date.';
    } else if (journey.journeyDate < todayIso) {
      errors.journeyDate = 'Journey date cannot be in the past.';
    }

    if (journey.returnDate && journey.journeyDate && journey.returnDate < journey.journeyDate) {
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
      if (!p.age.toString().trim() || Number.isNaN(numericAge) || numericAge < 0 || numericAge > 120) {
        err.age = 'Enter age (0-120)';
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

    setSubmittedReference(data.reference);
    toast.success('Booking request submitted.');
  }

  if (submittedReference) {
    return (
      <div className="max-w-2xl">
        <div className="card-surface p-6 sm:p-8">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-bold text-slate-900">
              Booking request received
            </h1>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            Your booking reference is{' '}
            <span className="font-semibold text-slate-900">{submittedReference}</span>.
          </p>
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
                maxTatkalPassengers={maxTatkalPassengers}
                tatkalCutOffLabel={tatkalCutOffLabel}
              />
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              {journey.travelType !== 'hotel' ? (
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
              ) : null}

              <div>
                <label htmlFor="booking-destination" className="field-label">
                  {journey.travelType === 'hotel' ? 'City / Location' : 'To'}{' '}
                  <span aria-hidden="true">*</span>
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
                  {journey.travelType === 'hotel' ? 'Check-in date' : 'Journey date'}{' '}
                  <span aria-hidden="true">*</span>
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
                  {journey.travelType === 'hotel'
                    ? 'Check-out date'
                    : 'Return date (optional)'}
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
                <dd className="mt-0.5 font-medium capitalize text-slate-900">
                  {journey.travelType}
                  {isTrain ? ` (${journey.bookingType})` : ''}
                </dd>
              </div>
              {journey.source ? (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Route</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {journey.source} to {journey.destination}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Location</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {journey.destination}
                  </dd>
                </div>
              )}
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
                      Boarding &amp; berth
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {journey.boardingStation} · {journey.berthPreference}
                    </dd>
                  </div>
                </>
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
                    <span className="text-slate-600">
                      {p.age} yrs · {p.gender} · {p.passengerType}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {isTatkal ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Submitting a Tatkal request does not guarantee a confirmed ticket.
              </p>
            ) : null}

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
