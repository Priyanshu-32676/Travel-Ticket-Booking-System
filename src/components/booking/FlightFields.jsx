import { BAGGAGE, CABINS, FLEXIBLE, STOPS, TIMES } from '../../utils/flight';

const SELECTS = [['time', 'Departure time', TIMES], ['stops', 'Stops', STOPS], ['baggage', 'Baggage', BAGGAGE], ['flexible_days', 'Is the date flexible?', FLEXIBLE]];

export default function FlightFields({ values, onChange }) {
  const set = (field) => (e) => onChange('flight', { ...values, [field]: e.target.value });
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="field-label">Cabin class</legend>
        <div className="flex flex-wrap gap-2">{CABINS.map(([v, text]) => <label key={v} className="rm-chip press relative cursor-pointer has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"><input type="radio" name="flight-cabin" value={v} checked={values.cabin === v} onChange={set('cabin')} className="absolute inset-0 cursor-pointer opacity-0" />{text}</label>)}</div>
      </fieldset>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {SELECTS.map(([field, label, options]) => (
          <div key={field} className={field === 'flexible_days' || field === 'time' ? 'col-span-2 sm:col-span-1' : ''}>
            <label htmlFor={`flight-${field}`} className="field-label">{label}</label>
            <select id={`flight-${field}`} value={values[field]} onChange={set(field)} className="field-input">{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
          </div>
        ))}
        <div className="col-span-2">
          <label htmlFor="flight-airline" className="field-label">Airline (optional)</label>
          <input id="flight-airline" type="text" maxLength={80} value={values.airline} onChange={set('airline')} placeholder="For example IndiGo" className="field-input" />
        </div>
      </div>
      <p className="text-sm text-slate-600">Names must match the ID or passport of each passenger. The fare is fixed only when the ticket is issued.</p>
    </div>
  );
}
