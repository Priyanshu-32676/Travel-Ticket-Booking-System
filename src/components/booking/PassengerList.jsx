import { Plus, Trash2 } from 'lucide-react';

const GENDERS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

const PASSENGER_TYPES = [
  { value: 'adult', label: 'Adult' },
  { value: 'child', label: 'Child' },
  { value: 'infant', label: 'Infant' },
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

export default function PassengerList({
  passengers,
  errors,
  maxPassengers,
  showBerthPreference = false,
  onAdd,
  onRemove,
  onChange,
}) {
  const canAdd = !maxPassengers || passengers.length < maxPassengers;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Passengers</h2>
          <p className="text-xs text-slate-500">
            {maxPassengers
              ? `Add between 1 and ${maxPassengers} passengers.`
              : 'Add at least 1 passenger.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onAdd}
          disabled={!canAdd}
          className="btn-secondary"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add passenger</span>
        </button>
      </div>

      {errors?.list ? (
        <p className="field-error" role="alert">
          {errors.list}
        </p>
      ) : null}

      <div className="space-y-4">
        {passengers.map((passenger, index) => {
          const itemErrors = errors?.items?.[index] || {};
          return (
            <fieldset
              key={index}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <legend className="text-sm font-semibold text-slate-900">
                  Passenger {index + 1}
                </legend>
                {passengers.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    aria-label={`Remove passenger ${index + 1}`}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor={`p-name-${index}`} className="field-label">
                    Full name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`p-name-${index}`}
                    type="text"
                    required
                    value={passenger.fullName}
                    onChange={(e) => onChange(index, 'fullName', e.target.value)}
                    aria-invalid={itemErrors.fullName ? 'true' : undefined}
                    aria-describedby={
                      itemErrors.fullName ? `p-name-err-${index}` : undefined
                    }
                    className="field-input"
                  />
                  {itemErrors.fullName ? (
                    <p id={`p-name-err-${index}`} className="field-error" role="alert">
                      {itemErrors.fullName}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={`p-age-${index}`} className="field-label">
                    Age <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`p-age-${index}`}
                    type="text"
                    inputMode="numeric"
                    required
                    value={passenger.age}
                    onChange={(e) => onChange(index, 'age', e.target.value)}
                    aria-invalid={itemErrors.age ? 'true' : undefined}
                    aria-describedby={
                      itemErrors.age ? `p-age-err-${index}` : undefined
                    }
                    className="field-input"
                  />
                  {itemErrors.age ? (
                    <p id={`p-age-err-${index}`} className="field-error" role="alert">
                      {itemErrors.age}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={`p-gender-${index}`} className="field-label">
                    Gender <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id={`p-gender-${index}`}
                    required
                    value={passenger.gender}
                    onChange={(e) => onChange(index, 'gender', e.target.value)}
                    aria-invalid={itemErrors.gender ? 'true' : undefined}
                    aria-describedby={
                      itemErrors.gender ? `p-gender-err-${index}` : undefined
                    }
                    className="field-input"
                  >
                    <option value="">Select</option>
                    {GENDERS.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  {itemErrors.gender ? (
                    <p id={`p-gender-err-${index}`} className="field-error" role="alert">
                      {itemErrors.gender}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor={`p-type-${index}`} className="field-label">
                    Passenger type <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id={`p-type-${index}`}
                    required
                    value={passenger.passengerType}
                    onChange={(e) => onChange(index, 'passengerType', e.target.value)}
                    aria-invalid={itemErrors.passengerType ? 'true' : undefined}
                    aria-describedby={
                      itemErrors.passengerType ? `p-type-err-${index}` : undefined
                    }
                    className="field-input"
                  >
                    {PASSENGER_TYPES.map((pt) => (
                      <option key={pt.value} value={pt.value}>
                        {pt.label}
                      </option>
                    ))}
                  </select>
                  {itemErrors.passengerType ? (
                    <p id={`p-type-err-${index}`} className="field-error" role="alert">
                      {itemErrors.passengerType}
                    </p>
                  ) : null}
                </div>

                {showBerthPreference ? (
                  <div>
                    <label htmlFor={`p-berth-${index}`} className="field-label">
                      Berth preference
                    </label>
                    <select
                      id={`p-berth-${index}`}
                      value={passenger.berthPreference || 'No preference'}
                      onChange={(e) =>
                        onChange(index, 'berthPreference', e.target.value)
                      }
                      className="field-input"
                    >
                      {BERTH_PREFERENCES.map((berth) => (
                        <option key={berth} value={berth}>
                          {berth}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
