import { useState } from 'react';
import { Button, Card, Tabs } from './ui';
import { driverTotals, rupees, sumOf } from '../../services/ridePaymentService';
import { formatDate, istDate } from '../../utils/rideFormat';

const DAY = 86400000;
const utc = (day) => Date.parse(`${day}T00:00:00Z`);
// The last weeks (Monday first) or months, newest first, by the day of the ride in India.
export function periods(rows, mode, today = istDate()) {
  const start = (day) => (mode === 'week' ? new Date(utc(day) - ((new Date(utc(day)).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10) : `${day.slice(0, 7)}-01`);
  const list = [start(today)];
  while (list.length < 4) list.push(start(new Date(utc(list.at(-1)) - DAY).toISOString().slice(0, 10)));
  return list.map((from) => {
    const mine = rows.filter((r) => start(istDate(r.departure_at)) === from);
    return { from, rides: new Set(mine.map((r) => r.ride_reference)).size, passengers: mine.length, share: sumOf(mine.filter((r) => !['refund_due', 'refunded'].includes(r.state)), 'share_paise'), sent: sumOf(mine, 'payout_paise') };
  });
}

// What passengers share of the fuel, and what has reached the driver. It is a cost coming back, so it is never called income.
export default function RideDriverShares({ rows }) {
  const [mode, setMode] = useState('week');
  const real = rows.filter((r) => !r.test);
  const label = (p, i) => (mode === 'month' ? new Date(utc(p.from)).toLocaleDateString('en-IN', { month: 'long', timeZone: 'UTC' }) : i === 0 ? 'This week' : `From ${formatDate(p.from).replace(/,? \d{4}$/, '')}`);
  return (
    <Card title="Fuel share" text="Your cost coming back. It is not income.">
      <dl className="space-y-2.5 text-sm">{driverTotals(real).map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">{k}</dt><dd className="font-display text-lg font-bold tabular-nums text-ink">{rupees(v)}</dd></div>)}</dl>
      {real.length ? (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <Tabs label="Summary by" value={mode} onChange={setMode} items={[{ id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }]} />
          <table className="w-full text-left text-sm"><caption className="sr-only">Fuel share of completed rides</caption>
            <thead><tr className="text-slate-600"><th scope="col" className="pb-1.5 font-semibold">Rides on</th><th scope="col" className="pb-1.5 text-right font-semibold">Rides</th><th scope="col" className="pb-1.5 text-right font-semibold">Share</th><th scope="col" className="pb-1.5 text-right font-semibold">Sent</th></tr></thead>
            <tbody>{periods(real, mode).map((p, i) => <tr key={p.from} className="border-t border-slate-100 tabular-nums"><td className="py-2">{label(p, i)}</td><td className="py-2 text-right">{p.rides}</td><td className="py-2 text-right">{rupees(p.share)}</td><td className="py-2 text-right">{rupees(p.sent)}</td></tr>)}</tbody></table>
        </div>
      ) : null}
      <Button small variant="secondary" className="mt-4" to="/customer/ridemate/payments?as=driver">All payments and UTRs</Button>
    </Card>
  );
}
