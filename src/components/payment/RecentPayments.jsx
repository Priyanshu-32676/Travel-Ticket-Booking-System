import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadPaymentHistory } from '../../services/automatedPaymentService';
import { formatCurrency, formatIndiaDateTime } from '../../utils/formatters';

export default function RecentPayments() {
  const [result, setResult] = useState(null);
  useEffect(() => { let active = true; loadPaymentHistory({ status: 'captured' }).then(r => { if (active) setResult(r); })
    .catch(() => { if (active) setResult({ error: 'Payments could not be loaded.' }); }); return () => { active = false; }; }, []);
  return <section className="card-surface motion-enter p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold text-ink">Recent successful payments</h2>
      <Link className="text-sm font-medium text-brand-800 hover:underline" to="/customer/payments">Payment history</Link></div>
    {!result ? <div className="skeleton mt-3 h-10 rounded" /> : result.error ? <p className="mt-2 text-sm text-red-800">{result.error}</p> :
      result.rows?.length ? <ul className="mt-3 divide-y divide-slate-200">{result.rows.slice(0, 3).map(r =>
        <li key={r.gateway_payment_id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
          <Link className="font-medium text-brand-800" to={'/customer/bookings/' + r.booking_id}>{r.source} → {r.destination}</Link>
          <span>{formatCurrency(r.amount_paise / 100, r.currency)} · {formatIndiaDateTime(r.gateway_created_at)}</span>
        </li>)}</ul> : <p className="mt-2 text-sm text-slate-600">Your successful payments will appear here.</p>}
  </section>;
}
