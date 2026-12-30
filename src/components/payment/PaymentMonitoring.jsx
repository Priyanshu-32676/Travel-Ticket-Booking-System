import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadPaymentMetrics } from '../../services/automatedPaymentService';

export default function PaymentMonitoring() {
  const [result, setResult] = useState(null);
  useEffect(() => { let active = true; loadPaymentMetrics().then(r => { if (active) setResult(r); }); return () => { active = false; }; }, []);
  const metrics = [['captured','Captured payments'],['pending','Pending attempts'],['failed','Failed attempts'],
    ['refunded','Refunded payments'],['processing','Awaiting processing'],['receipts','Receipts issued']];
  return <section className="card-surface space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Razorpay monitoring</h2>
      <Link className="btn-secondary" to="/admin/payments">Payment history</Link></div>
    {!result ? <div role="status" className="skeleton h-16 rounded" /> : result.error ?
      <p role="alert" className="text-sm text-red-800">{result.error}</p> :
      <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{metrics.map(([key,label]) =>
        <div key={key}><dt className="text-xs text-slate-600">{label}</dt><dd className="text-xl font-semibold">{result.data?.[key] ?? '—'}</dd></div>)}</dl>}
  </section>;
}
