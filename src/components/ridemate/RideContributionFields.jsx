import { Field } from './ui';
import { rupees } from '../../services/ridePaymentService';

// The driver's optional petrol and toll share, shown only when payments are switched on.
export default function RideContributionFields({ max, value, onChange, payout, onPayoutChange, feePercent = 0, transactionPaise = 0 }) {
  return (
    <fieldset className="space-y-4 rounded-2xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-ink">Petrol and toll share</legend>
      <Field label="Amount per seat for the whole route (₹). 0 means free." error={value > max && max ? `At most ₹${max} for this trip.` : ''}
        hint={value > max && max ? '' : max ? `At most ₹${max} for this trip. This shares the running cost between you and your passengers. It is not a fare.` : 'The limit appears after the route is calculated.'}>
        <input type="number" inputMode="numeric" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="rm-input" />
      </Field>
      {value > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Your UPI ID"><input value={payout.upi} autoComplete="off" autoCapitalize="none" onChange={(e) => onPayoutChange({ ...payout, upi: e.target.value })} placeholder="name@bank" className="rm-input" /></Field>
          <Field label="Name on that account"><input value={payout.name} autoComplete="name" onChange={(e) => onPayoutChange({ ...payout, name: e.target.value })} className="rm-input" /></Field>
          <p className="text-sm text-slate-600 sm:col-span-2">Passengers pay YatraSetu. After the ride, and when the payment has arrived, YatraSetu sends your full share to this UPI ID.{feePercent || transactionPaise ? ` On top of your share, passengers pay YatraSetu a ${feePercent}% platform fee${transactionPaise ? ` and a ${rupees(transactionPaise)} transaction fee` : ''}.` : ''}</p>
        </div>
      ) : null}
    </fieldset>
  );
}
