import { useState } from 'react';
import { submitRideReport } from '../../services/rideBookingService';

const CATEGORIES = [
  ['unsafe_driving', 'Unsafe driving'],
  ['wrong_vehicle', 'Vehicle or driver did not match'],
  ['harassment', 'Harassment or threat'],
  ['no_show', 'No-show was marked wrongly'],
  ['fake_profile', 'Fake profile'],
  ['sos', 'Emergency (call 112 first)'],
  ['other', 'Something else'],
];

export default function RideReportForm({ bookingId = null, canBlock = false, onDone }) {
  const [category, setCategory] = useState('unsafe_driving');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (details.trim().length < 3) { setError('Please describe what happened.'); return; }
    setBusy(true);
    const { data, error: err } = await submitRideReport({ category, details, bookingId, block });
    setBusy(false);
    setError(err || '');
    if (!err) { setReference(data.report_reference); setDetails(''); onDone?.(); }
  }

  if (reference) return <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">Report saved. Reference: <strong>{reference}</strong>. Our team will read it during working hours.</p>;

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-semibold text-ink">
        What happened?
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="field-input mt-1">
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm font-semibold text-ink">
        Details
        <textarea rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} className="field-input mt-1" />
      </label>
      {canBlock ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} /> Block this person from my future rides
        </label>
      ) : null}
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <button type="submit" disabled={busy} className="btn-secondary">{busy ? 'Saving…' : 'Send report'}</button>
    </form>
  );
}
