import { CABINS } from '../../utils/flight';

const FIELDS = [
  ['airline', 'Airline', { required: true, maxLength: 80, placeholder: 'IndiGo' }], ['flight_number', 'Flight number', { required: true, maxLength: 80, placeholder: '6E 2134' }],
  ['departs_at', 'Departure (local time)', { required: true, type: 'datetime-local' }], ['arrives_at', 'Arrival (local time)', { required: true, type: 'datetime-local' }],
  ['stops', 'Stops', { maxLength: 80, placeholder: 'Non-stop, or 1 stop in Hyderabad' }], ['baggage', 'Baggage', { required: true, maxLength: 200, placeholder: '7 kg cabin, 15 kg checked' }],
];

// What the customer will see in the quotation. Everything comes from the page where the ticket will be booked.
export default function FlightOfferFields({ values, onChange, returnDate }) {
  const set = (field) => (e) => onChange({ ...values, [field]: e.target.value });
  return (
    <fieldset className="motion-enter space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">Flight you offer</legend>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map(([field, label, props]) => (
          <div key={field}>
            <label htmlFor={`offer-${field}`} className="field-label">{label}{props.required ? <span aria-hidden="true"> *</span> : null}</label>
            <input id={`offer-${field}`} type="text" {...props} value={values[field]} onChange={set(field)} className="field-input" />
          </div>
        ))}
        <div>
          <label htmlFor="offer-cabin" className="field-label">Cabin class</label>
          <select id="offer-cabin" value={values.cabin} onChange={set('cabin')} className="field-input">{CABINS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
        {returnDate ? (
          <div className="sm:col-span-2">
            <label htmlFor="offer-return" className="field-label">Return flight <span aria-hidden="true">*</span></label>
            <input id="offer-return" type="text" required maxLength={200} value={values.return_flight} onChange={set('return_flight')} placeholder="IndiGo 6E 2135, 12 Feb, 18:30 to 20:45" className="field-input" />
          </div>
        ) : null}
      </div>
      <div>
        <label htmlFor="offer-cancellation" className="field-label">Cancellation and change terms of the airline <span aria-hidden="true">*</span></label>
        <textarea id="offer-cancellation" required rows={2} maxLength={1000} value={values.cancellation} onChange={set('cancellation')} placeholder="Copy the fare rules: what the airline keeps, and until when" className="field-input" />
      </div>
    </fieldset>
  );
}
