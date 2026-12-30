import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadPaymentMetrics } from '../../services/automatedPaymentService';

export default function PaymentMonitoring() {
  const [result, setResult] = useState(null);
  useEffect(() => { let active = true; loadPaymentMetrics().then(r => { if (active) setResult(r); }); return () => { active = false; }; }, []);
  const metrics = [['captured','Captured payments'],['pending','Pending attempts'],['failed','Failed attempts'],
    ['refunded','Refunded payments'],['processing','Awaiting processing'],['receipts','Receipts issued']];
  return <section className="card-surface space-y-4 p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold text-ink">Razorpay monitoring</h2>
      <Link className="btn-secondary" to="/admin/payments">Payment history</Link></div>
    {!result ? <div role="status" className="skeleton h-16 rounded" /> : result.error ?
      <p role="alert" className="text-sm text-red-800">{result.error}</p> :
      <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">{metrics.map(([key,label]) =>
        <div key={key}><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 font-display text-2xl font-bold text-ink">{result.data?.[key] ?? '—'}</dd></div>)}</dl>}
  </section>;
}
