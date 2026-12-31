import { useState } from 'react';
import { sendRideEvidence, submitRideReport } from '../../services/rideBookingService';
import { validateRideDocumentFile, prepareRideDocument } from '../../services/rideDocumentService';
import { consentPoints } from '../../content/ridemate/consent';
import { Button, CheckList, CheckRow, Field, Notice, everyPoint } from './ui';
import { BRAND } from '../../config/brand';

export const REPORT_CATEGORIES = {
  sos: 'Emergency (call 112 first)', accident: 'Accident', unsafe_driving: 'Unsafe driving', threats: 'Threats', harassment: 'Harassment', theft: 'Theft',
  driver_misconduct: 'Driver behaved badly', passenger_misconduct: 'Passenger behaved badly', wrong_vehicle: 'Vehicle or driver did not match',
  fraud: 'Fraud', extra_charges: 'Asked for extra money', payment_dispute: 'Payment problem', cancellation: 'Cancellation', no_show: 'No-show was marked wrongly',
  fake_profile: 'Fake profile', fake_documents: 'Fake documents', commercial_misuse: 'Used as a taxi or business', lost_belongings: 'Lost belongings', other: 'Something else', review: 'A review breaks the rules',
};
// People choose from these. A dispute has its own form on the booking page.
const GROUPS = [
  ['Safety', ['sos', 'accident', 'unsafe_driving', 'threats', 'harassment', 'theft']], ['The ride', ['driver_misconduct', 'passenger_misconduct', 'wrong_vehicle', 'cancellation', 'no_show', 'lost_belongings']],
  ['Money', ['fraud', 'extra_charges', 'payment_dispute']], ['Account and rules', ['fake_profile', 'fake_documents', 'commercial_misuse', 'other']],
];
const SERIOUS = ['accident', 'threats', 'harassment', 'theft', 'unsafe_driving'];
const MAX_FILES = 5;
const POINTS = consentPoints('complaint');

export default function RideReportForm({ bookingId = null, canBlock = false, only = '', onDone }) {
  const [category, setCategory] = useState(only);
  const [details, setDetails] = useState('');
  const [files, setFiles] = useState([]);
  const [block, setBlock] = useState(false);
  const [ticked, setTicked] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const plain = ['sos', 'review'].includes(category); // sent without the extra statement

  async function submit(e) {
    e.preventDefault();
    const wrong = !category ? 'Choose what happened.' : details.trim().length < 3 ? 'Please describe what happened.' : files.length > MAX_FILES ? `Choose at most ${MAX_FILES} files.`
      : files.map((f) => validateRideDocumentFile(f, 'evidence')).find(Boolean) || (!plain && !everyPoint(POINTS, ticked) ? 'Please confirm that what you write is true.' : '');
    setError(wrong);
    if (wrong) return;
    setBusy('Saving…');
    const { data, error: failed } = await submitRideReport({ category, details, bookingId, block });
    if (failed) { setBusy(''); setError(failed); return; }
    const lost = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Sending file ${i + 1} of ${files.length}…`);
      const { file: small } = await prepareRideDocument(file, 'evidence');
      const { error: notSent } = await sendRideEvidence(data.report_id, small ?? file);
      if (notSent) lost.push(`${file.name}: ${notSent}`);
    }
    setBusy('');
    setSaved({ reference: data.report_reference, lost });
    onDone?.();
  }

  if (saved) {
    return (
      <div className="space-y-3">
        <Notice tone="green" role="status" title="Complaint saved">Reference <strong>{saved.reference}</strong>. {only ? 'Our team reads it during working hours.' : 'We confirm it within 24 hours and aim to decide within 7 days. You can follow it in the Safety Centre.'}</Notice>
        {saved.lost.length ? <Notice tone="amber" role="alert" title="Some files did not arrive">{saved.lost.join(' ')} Your complaint is saved. You can add files in the Safety Centre.</Notice> : null}
      </div>
    );
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {only ? <p className="text-sm text-slate-700">We hide a review that has insults, private details or a lie about what happened. A low rating alone is allowed.</p> : (
        <Field label="What happened?"><select value={category} onChange={(e) => setCategory(e.target.value)} className="rm-input"><option value="">Choose</option>{GROUPS.map(([g, keys]) => <optgroup key={g} label={g}>{keys.map((k) => <option key={k} value={k}>{REPORT_CATEGORIES[k]}</option>)}</optgroup>)}</select></Field>
      )}
      {category === 'sos' || SERIOUS.includes(category) ? <Notice tone="red" title={category === 'sos' ? 'Call 112 first' : 'In danger, or someone is hurt? Call 112 first'} action={<Button href="tel:112" variant="danger" small>Call 112</Button>}>{BRAND} does not run an emergency service. For a crime go to the police as well. You do not have to wait for our answer.</Notice> : null}
      {['fraud', 'payment_dispute'].includes(category) ? <Notice tone="amber" title="Lost money in a payment fraud? Call 1930 at once" action={<Button href="tel:1930" variant="dark" small>Call 1930</Button>}>That is the national helpline for financial cyber fraud. Tell your bank too.</Notice> : null}
      <Field label="Details" hint={bookingId || only ? '' : 'About a ride? Report it from the booking, then we know which one it was.'}><textarea rows={4} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} className="rm-input" /></Field>
      {only ? null : <Field label="Evidence (optional)" hint={`Up to ${MAX_FILES} photos or PDF files, 5 MB each. Only our reviewers see them. Cover card and account numbers.`}><input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFiles([...e.target.files])} className="block w-full text-sm text-slate-700 file:mr-3 file:min-h-[44px] file:rounded-xl file:border-0 file:bg-slate-100 file:px-4 file:font-semibold file:text-ink" /></Field>}
      {canBlock ? <CheckRow checked={block} onChange={setBlock} label="Block this person" text="Neither of you sees the other's rides again. You can undo this in the Safety Centre." /> : null}
      {category && !plain ? <CheckList points={POINTS} ticked={ticked} onChange={setTicked} label="Before you send" /> : null}
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      <Button type="submit" busy={Boolean(busy)} className="w-full">{busy || 'Send complaint'}</Button>
    </form>
  );
}
