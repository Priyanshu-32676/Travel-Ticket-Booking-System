import { rupees, shareWith } from '../../services/ridePaymentService';
import { formatDate, formatKm } from '../../utils/rideFormat';

export const TOLL = 'Toll is not included. If there is a toll, everyone in the vehicle, the driver too, shares it equally.';
const UNIT = { petrol: 'litre of petrol', diesel: 'litre of diesel', cng: 'kg of CNG', electric: 'unit of electricity' };

// Label and value pairs, the last one can be the sum.
export function Lines({ rows, total }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-slate-600">{k}</dt><dd className="text-right font-semibold tabular-nums text-ink">{v}</dd></div>)}
      {total ? <div className="flex justify-between gap-4 border-t border-slate-200 pt-2"><dt className="font-semibold text-ink">{total[0]}</dt><dd className="text-right font-display text-lg font-bold tabular-nums text-ink">{total[1]}</dd></div> : null}
    </dl>
  );
}

// How the running cost of the journey was calculated.
export function fareRows(fare) {
  const known = fare.price_paise && fare.mileage;
  return [
    ['Road distance', formatKm(fare.distance_meters)],
    known ? ['Mileage of the vehicle', `${Number(fare.mileage)} km`] : null,
    known ? [`Price per ${UNIT[fare.energy] ?? 'litre'}${fare.price_at ? `, ${formatDate(fare.price_at)}` : ''}`, rupees(fare.price_paise)] : null,
    [{ fuel: 'Fuel cost of the journey', limit: 'Fuel cost, up to our limit per km', rate: 'Running cost, by our rate per km' }[fare.basis] ?? 'Cost of the journey', rupees(fare.cost_paise)],
  ];
}

// The estimate for each number of passengers. Nobody ever pays more than the agreed share.
export function ByPassengers({ fare, share }) {
  return (
    <table className="w-full text-sm">
      <caption className="mb-1 text-left font-semibold text-ink">If fewer or more people travel</caption>
      <thead><tr className="text-left text-slate-600"><th scope="col" className="py-1 font-normal">Passengers</th><th scope="col" className="py-1 text-right font-normal">Each pays</th><th scope="col" className="py-1 text-right font-normal">Driver bears</th></tr></thead>
      <tbody>{Array.from({ length: fare.seats }, (_, i) => i + 1).map((n) => {
        const each = Math.min(share, shareWith(fare, n));
        return <tr key={n} className="border-t border-slate-100 tabular-nums"><td className="py-1 text-ink">{n}</td><td className="py-1 text-right font-semibold text-ink">{rupees(each)}</td><td className="py-1 text-right text-slate-700">{rupees(fare.cost_paise - each * n)}</td></tr>;
      })}</tbody>
    </table>
  );
}

export function FareDetails({ fare, share }) {
  if (!fare?.cost_paise) return <p className="text-sm text-slate-600">{TOLL}</p>;
  return (
    <details className="rounded-2xl p-4 ring-1 ring-inset ring-slate-200">
      <summary className="flex min-h-[28px] cursor-pointer items-center text-sm font-semibold text-ink">How this is calculated</summary>
      <div className="mt-3 space-y-4">
        <Lines rows={fareRows(fare)} />
        <ByPassengers fare={fare} share={share} />
        <p className="text-sm text-slate-600">This is an estimate per seat for the whole route. The final share is worked out after the ride from the people who really travelled on each part. It can only be lower than the agreed amount, never higher.</p>
        <p className="text-sm text-slate-600">{TOLL}</p>
      </div>
    </details>
  );
}
