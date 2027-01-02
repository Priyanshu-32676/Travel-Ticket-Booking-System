import { useEffect, useState } from 'react';
import { requestRailRadar } from '../../services/railRadarService';

export default function RailRadarUsageCard() {
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    requestRailRadar('usage').then(result => {
      if (!active) return;
      setUsage(result.data || null);
      setError(result.error || '');
      setLoading(false);
    });
    return () => { active = false; };
  }, []);
  async function refresh() {
    setLoading(true);
    const result = await requestRailRadar('usage');
    setUsage(result.data || null);
    setError(result.error || '');
    setLoading(false);
  }
  return <section className="card-surface space-y-3 p-5" aria-labelledby="rail-usage-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="rail-usage-heading" className="text-lg font-semibold text-slate-900">RailRadar API usage</h2>
      <button type="button" className="btn-secondary" disabled={loading} onClick={refresh}>Refresh usage</button>
    </div>
    {loading ? <p role="status" className="text-sm text-slate-600">Loading usage…</p> : error ?
      <p role="status" className="text-sm text-slate-600">{error}</p> : usage && !usage.configured ?
      <p role="status" className="text-sm text-slate-600">RailRadar API key is not configured.</p> : usage && <>
        <p className="text-sm text-slate-700">{usage.estimatedRequests} / {usage.monthlyLimit} estimated requests in {usage.month} (UTC)</p>
        <progress className="h-2 w-full accent-brand-600" max={usage.monthlyLimit}
          value={Math.min(usage.estimatedRequests, usage.monthlyLimit)} aria-label="Estimated monthly API usage" />
        <p className="text-xs text-slate-600">
          Limit {usage.minuteLimit} per minute. Provider remaining this billing period · {usage.providerRemaining ?? 'Not reported'}.
          Local estimates count outbound attempts since the UTC month began.
        </p>
      </>}
  </section>;
}
