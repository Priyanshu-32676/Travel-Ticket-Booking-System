import { useState } from 'react';
import { Lines, TOLL, fareRows, ByPassengers } from './RideFare';
import { Button, Failed, Field, Notice, Skeleton } from './ui';
import { rideFees, rupees } from '../../services/ridePaymentService';
import { mileageUnit, setRideVehicleMileage } from '../../services/rideVehicleService';
import { BRAND } from '../../config/brand';

function MileageForm({ vehicle, onSaved }) {
  const [km, setKm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error: failed } = await setRideVehicleMileage(vehicle.id, km);
    setBusy(false);
    setError(failed || '');
    if (!failed) onSaved();
  }
  return (
    <div className="space-y-3">
      <Field label={`Mileage of your ${vehicle.manufacturer} ${vehicle.model} (${mileageUnit(vehicle)})`} hint="What it really does on the road. We need it once to calculate the fuel cost." error={error}>
        <input type="number" inputMode="decimal" min={1} step={0.1} value={km} onChange={(e) => setKm(e.target.value)} className="rm-input" />
      </Field>
      <Button small busy={busy} disabled={!(Number(km) > 0)} onClick={save}>Save mileage</Button>
    </div>
  );
}

// What the journey costs and what each passenger pays. The database calculates all of it. The driver only picks an amount near the average.
export default function RideContributionFields({ vehicle, fare, error, onRetry, onMileage, open, value, onChange, payout, onPayoutChange }) {
  const body = () => {
    if (error) return <Failed message={error} onRetry={onRetry} />;
    if (fare === undefined) return <Skeleton n={1} className="h-32" />;
    if (!fare) return <p className="text-sm text-slate-600">The calculation appears when the road route is ready.</p>;
    if (fare.needs_mileage) return <MileageForm vehicle={vehicle} onSaved={onMileage} />;
    const [min, average, max] = [fare.min_paise, fare.average_paise, fare.max_paise].map((p) => p / 100);
    if (max < 1) return <p className="text-sm text-slate-600">This trip costs so little that there is nothing to share. The ride is free.</p>;
    const share = value * 100;
    const fees = rideFees(share, { feePercent: Number(fare.fee_percent), transactionPaise: fare.transaction_paise, taxPercent: Number(fare.tax_percent) });
    const wrong = value > max ? `At most ₹${max} for this trip.` : value > 0 && value < min ? `At least ₹${min} for this trip, or 0 for a free ride.` : '';
    return (
      <>
        <Lines rows={[...fareRows(fare), ['Your own share when all seats are taken', rupees(fare.cost_paise - fare.average_paise * fare.seats)]]} />
        <dl className="grid grid-cols-3 gap-2 text-center text-sm">
          {[['Lowest', min], ['Average', average], ['Highest', max]].map(([k, v]) => <div key={k} className={`rounded-xl p-2 ${k === 'Average' ? 'bg-ink text-white' : 'bg-slate-50 text-ink'}`}><dt className={k === 'Average' ? 'text-slate-200' : 'text-slate-600'}>{k}</dt><dd className="font-display text-lg font-bold tabular-nums">₹{v}</dd></div>)}
        </dl>
        {open ? (
          <>
            <Field label="Amount per seat for the whole route (₹). 0 means free." error={wrong} hint={wrong ? '' : `₹${min} to ₹${max}. We have filled in the average. This shares the fuel cost, it is not a fare.`}>
              <input type="number" inputMode="numeric" min={0} max={max} step={1} value={value} onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="rm-input" />
            </Field>
            {value > 0 && !wrong ? (
              <>
                <Lines rows={[['Your passenger pays you', rupees(share)], [`Platform fee, ${Number(fare.fee_percent)}%`, rupees(fees.platform)], ['Fixed fee per booking', rupees(fees.fixed)], fees.tax ? [`Tax on the fees, ${Number(fare.tax_percent)}%`, rupees(fees.tax)] : null]} total={['One passenger pays at most', rupees(fees.total)]} />
                <ByPassengers fare={fare} share={share} />
                {payout.saved ? (
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-slate-700"><span>{fare.timing === 'direct' ? 'Passengers pay' : 'Your share is sent to'} <strong className="text-ink">{payout.saved}</strong> ({payout.name}).</span><button type="button" className="rm-link min-h-[44px]" onClick={() => onPayoutChange({ ...payout, saved: null, upi: '' })}>Use another UPI ID</button></p>
                ) : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Your UPI ID"><input value={payout.upi} autoComplete="off" autoCapitalize="none" onChange={(e) => onPayoutChange({ ...payout, upi: e.target.value })} placeholder="name@bank" className="rm-input" /></Field>
                  <Field label="Name on that account"><input value={payout.name} autoComplete="name" onChange={(e) => onPayoutChange({ ...payout, name: e.target.value })} className="rm-input" /></Field>
                </div>}
                {fare.timing === 'direct' ? (
                  <label className="flex min-h-[44px] cursor-pointer gap-3 rounded-2xl border border-slate-200 p-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-ink" checked={Boolean(payout.shown)} onChange={(e) => onPayoutChange({ ...payout, shown: e.target.checked })} /><span><span className="block font-semibold text-ink">My passengers may see this UPI ID and name</span><span className="text-slate-600">Only after a completed ride, on the page of that booking, so that they can pay me. I can stop this under Payments.</span></span></label>
                ) : null}
                <p className="text-sm text-slate-600">{fare.timing === 'direct' ? `Passengers pay the fee to ${BRAND} before the ride, and your share straight to you by UPI after the ride.` : `${fare.timing === 'before' ? `Passengers pay ${BRAND} before the ride.` : `Passengers pay ${BRAND} after the ride.`} When the payment has arrived, ${BRAND} sends your share to this UPI ID.`} If fewer people travel, nobody pays more than the agreed amount and you bear the rest.</p>
              </>
            ) : null}
          </>
        ) : null}
        <Notice>{TOLL}</Notice>
      </>
    );
  };
  return (
    <fieldset className="space-y-4 rounded-2xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-ink">Fuel cost and share</legend>
      {body()}
    </fieldset>
  );
}
