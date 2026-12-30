// The driver's optional petrol and toll share, shown only when payments are switched on.
export default function RideContributionFields({ max, value, onChange, payout, onPayoutChange }) {
  return (
    <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <legend className="px-1 text-xs font-bold text-[#101828]">Petrol and toll share</legend>
      <div>
        <label htmlFor="offer-share" className="block text-xs font-semibold text-[#667085]">Amount per seat for the whole route (₹). 0 means free.</label>
        <input id="offer-share" type="number" inputMode="numeric" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
        <p className={`mt-1 text-xs ${value > max ? 'font-semibold text-rose-700' : 'text-[#667085]'}`}>
          {max ? `At most ₹${max} for this trip. This shares the running cost between you and your passengers. It is not a fare.` : 'The limit appears after the route is calculated.'}
        </p>
      </div>
      {value > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-[#667085]">Your UPI ID
            <input value={payout.upi} autoComplete="off" onChange={(e) => onPayoutChange({ ...payout, upi: e.target.value })} placeholder="name@bank" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
          <label className="block text-xs font-semibold text-[#667085]">Name on that account
            <input value={payout.name} onChange={(e) => onPayoutChange({ ...payout, name: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
          <p className="text-xs text-[#667085] sm:col-span-2">Passengers pay YatraSetu. YatraSetu sends the money to this UPI ID after the ride is completed.</p>
        </div>
      ) : null}
    </fieldset>
  );
}
