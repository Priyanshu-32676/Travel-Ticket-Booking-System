import TatkalNotice from './TatkalNotice';

const TRAIN_CLASSES = [
  { value: '1A', label: '1A - First AC' },
  { value: '2A', label: '2A - AC 2 Tier' },
  { value: '3A', label: '3A - AC 3 Tier' },
  { value: '3E', label: '3E - AC 3 Economy' },
  { value: 'CC', label: 'CC - AC Chair Car' },
  { value: 'EC', label: 'EC - Executive Chair Car' },
  { value: 'SL', label: 'SL - Sleeper' },
  { value: '2S', label: '2S - Second Sitting' },
];

const BERTH_PREFERENCES = [
  'No preference',
  'Lower',
  'Middle',
  'Upper',
  'Side Lower',
  'Side Upper',
  'Window',
];

export default function TrainFields({
  values,
  errors,
  onChange,
  maxTatkalPassengers = 4,
  tatkalCutOffLabel = '',
}) {
  return (
    <fieldset className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        Train details
      </legend>

      <div>
        <span className="field-label">
          Booking type <span aria-hidden="true">*</span>
        </span>
        <div className="mt-1 flex flex-wrap gap-3">
          {['normal', 'tatkal'].map((type) => (
            <label
              key={type}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium ${
                values.bookingType === type
                  ? 'border-brand-800 bg-brand-50 text-brand-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <input
                type="radio"
                name="bookingType"
                value={type}
                checked={values.bookingType === type}
                onChange={(e) => onChange('bookingType', e.target.value)}
                className="accent-brand-800"
              />
              <span className="capitalize">{type}</span>
            </label>
          ))}
        </div>
      </div>

      {values.bookingType === 'tatkal' ? (
        <TatkalNotice
          maxPassengers={maxTatkalPassengers}
          cutOffLabel={tatkalCutOffLabel}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="train-number-name" className="field-label">
            Train number or name <span aria-hidden="true">*</span>
          </label>
          <input
            id="train-number-name"
            name="trainNumberOrName"
            type="text"
            required
            placeholder="e.g. 12951 or Mumbai Rajdhani"
            value={values.trainNumberOrName}
            onChange={(e) => onChange('trainNumberOrName', e.target.value)}
            aria-invalid={errors.trainNumberOrName ? 'true' : undefined}
            aria-describedby={
              errors.trainNumberOrName ? 'train-number-name-error' : undefined
            }
            className="field-input"
          />
          {errors.trainNumberOrName ? (
            <p id="train-number-name-error" className="field-error" role="alert">
              {errors.trainNumberOrName}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="train-class" className="field-label">
            Class <span aria-hidden="true">*</span>
          </label>
          <select
            id="train-class"
            name="trainClass"
            required
            value={values.trainClass}
            onChange={(e) => onChange('trainClass', e.target.value)}
            aria-invalid={errors.trainClass ? 'true' : undefined}
            aria-describedby={errors.trainClass ? 'train-class-error' : undefined}
            className="field-input"
          >
            <option value="">Select class</option>
            {TRAIN_CLASSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {errors.trainClass ? (
            <p id="train-class-error" className="field-error" role="alert">
              {errors.trainClass}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="boarding-station" className="field-label">
            Boarding station <span aria-hidden="true">*</span>
          </label>
          <input
            id="boarding-station"
            name="boardingStation"
            type="text"
            required
            placeholder="Station name or code"
            value={values.boardingStation}
            onChange={(e) => onChange('boardingStation', e.target.value)}
            aria-invalid={errors.boardingStation ? 'true' : undefined}
            aria-describedby={
              errors.boardingStation ? 'boarding-station-error' : undefined
            }
            className="field-input"
          />
          {errors.boardingStation ? (
            <p id="boarding-station-error" className="field-error" role="alert">
              {errors.boardingStation}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="berth-preference" className="field-label">
            Berth preference
          </label>
          <select
            id="berth-preference"
            name="berthPreference"
            value={values.berthPreference}
            onChange={(e) => onChange('berthPreference', e.target.value)}
            className="field-input"
          >
            {BERTH_PREFERENCES.map((berth) => (
              <option key={berth} value={berth}>
                {berth}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}
