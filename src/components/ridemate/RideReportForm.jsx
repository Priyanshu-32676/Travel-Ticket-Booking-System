import { useState } from 'react';
import { submitRideReport } from '../../services/rideBookingService';
import { Button, CheckRow, Field, Notice } from './ui';

export const REPORT_CATEGORIES = {
  unsafe_driving: 'Unsafe driving', wrong_vehicle: 'Vehicle or driver did not match', harassment: 'Harassment or threat', no_show: 'No-show was marked wrongly',
  fake_profile: 'Fake profile', sos: 'Emergency (call 112 first)', other: 'Something else',
};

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

  if (reference) return <Notice tone="green" role="status" title="Report saved">Reference <strong>{reference}</strong>. Our team reads it during working hours.</Notice>;
  return (
    <form onSubmit={submit} className="space-y-4">
      {category === 'sos' ? <Notice tone="red" title="Call 112 first" action={<Button href="tel:112" variant="danger" small>Call 112</Button>}>YatraSetu does not run an emergency service.</Notice> : null}
      <Field label="What happened?"><select value={category} onChange={(e) => setCategory(e.target.value)} className="rm-input">{Object.entries(REPORT_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="Details"><textarea rows={4} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} className="rm-input" /></Field>
      {canBlock ? <CheckRow checked={block} onChange={setBlock} label="Block this person" text="Neither of you sees the other's rides again. You can undo this in the Safety Centre." /> : null}
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      <Button type="submit" busy={busy} className="w-full">{busy ? 'Saving…' : 'Send report'}</Button>
    </form>
  );
}
