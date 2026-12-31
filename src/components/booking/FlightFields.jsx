import { BAGGAGE, CABINS, FLEXIBLE, STOPS, TIMES } from '../../utils/flight';

const SELECTS = [['cabin', 'Cabin class', CABINS], ['time', 'Departure time', TIMES], ['stops', 'Stops', STOPS], ['baggage', 'Baggage', BAGGAGE], ['flexible_days', 'Is the date flexible?', FLEXIBLE]];

export default function FlightFields({ values, onChange }) {
  const set = (field) => (e) => onChange('flight', { ...values, [field]: e.target.value });
  return (
    <fieldset className="motion-enter space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">Flight details</legend>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SELECTS.map(([field, label, options]) => (
          <div key={field}>
            <label htmlFor={`flight-${field}`} className="field-label">{label}</label>
            <select id={`flight-${field}`} value={values[field]} onChange={set(field)} className="field-input">
              {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
            </select>
          </div>
        ))}
        <div>
          <label htmlFor="flight-airline" className="field-label">Airline (optional)</label>
          <input id="flight-airline" type="text" maxLength={80} value={values.airline} onChange={set('airline')} placeholder="For example IndiGo" className="field-input" />
        </div>
      </div>
      <p className="text-xs text-slate-600">Names must match the ID or passport of each passenger. The fare is fixed only when the ticket is issued.</p>
    </fieldset>
  );
}
