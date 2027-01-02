import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { REPORT_CATEGORIES } from './RideReportForm';
import { Badge, Button, Card, Field, Notice, Sheet, ask } from './ui';
import { sendRideEvidence } from '../../services/rideBookingService';
import { prepareRideDocument } from '../../services/rideDocumentService';
import { submitFraudClaim, submitRideAppeal } from '../../services/ridePolicyService';
import { rupees } from '../../services/ridePaymentService';
import { formatDay } from '../../utils/rideFormat';

const STATUS = { OPEN: ['Received', 'amber'], IN_REVIEW: ['Being checked', 'blue'], RESOLVED: ['Decided', 'green'], DISMISSED: ['Closed', 'grey'] };
const CLAIM = { SUBMITTED: 'being checked', APPROVED: 'approved', REJECTED: 'declined', PAID: 'paid' };
const CLAIMABLE = ['fraud', 'fake_profile', 'fake_documents', 'extra_charges', 'payment_dispute'];

export function MyComplaints({ reports, assistance, onChange }) {
  const [claim, setClaim] = useState(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const target = useRef(null);
  async function add(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const { file: small, error: wrong } = await prepareRideDocument(file, 'evidence');
    if (wrong) { toast.error(wrong); return; }
    const { error } = await sendRideEvidence(target.current, small);
    if (error) toast.error(error); else { toast.success('File added'); onChange(); }
  }
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    const { error } = await submitFraudClaim({ reportId: claim.id, paise: Math.round(Number(claim.amount) * 100), statement: claim.statement.trim(), police: claim.police.trim() });
    setBusy(false);
    if (error) { setClaim({ ...claim, error }); return; }
    setClaim(null); toast.success('Your request is saved'); onChange();
  }
  if (!reports.length) return <p className="text-sm text-slate-600">You have not reported anything.</p>;
  return (
    <>
      <ul aria-label="My reports" className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
        {reports.map((r) => {
          const open = ['OPEN', 'IN_REVIEW'].includes(r.status);
          return (
            <li key={r.report_reference} className="py-3">
              <div className="flex items-start justify-between gap-3"><span><span className="block font-semibold text-ink">{REPORT_CATEGORIES[r.category]?.replace(' (call 112 first)', '') ?? 'Result of a booking'}</span><span className="text-slate-600">{r.report_reference}, {formatDay(r.created_at)}{r.booking_reference ? `, booking ${r.booking_reference}` : ''}</span></span><Badge tone={STATUS[r.status]?.[1]}>{STATUS[r.status]?.[0]}</Badge></div>
              {r.outcome ? <p className="mt-2 rounded-xl bg-slate-50 p-3 text-slate-700"><strong className="text-ink">Our answer:</strong> {r.outcome}</p> : open ? <p className="mt-1 text-slate-600">We aim to decide by {formatDay(r.decide_by)}.{r.files ? ` ${r.files} file${r.files > 1 ? 's' : ''} added.` : ''}</p> : null}
              {r.claim ? <p className="mt-2 text-slate-700">Request for assistance {r.claim.claim_reference} is {CLAIM[r.claim.status]}{r.claim.approved_paise ? `: ${rupees(r.claim.approved_paise)}` : ''}.{r.claim.status === 'REJECTED' ? ` Reason: ${r.claim.reason}` : ''}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {open && r.files < 5 ? <Button small variant="secondary" onClick={() => { target.current = r.id; picker.current.click(); }}>Add a file</Button> : null}
                {assistance && !r.claim && r.booking_reference && CLAIMABLE.includes(r.category) ? <Button small variant="quiet" onClick={() => setClaim({ id: r.id, amount: '', statement: '', police: '', error: '' })}>Ask for fraud assistance</Button> : null}
              </div>
            </li>
          );
        })}
      </ul>
      <input ref={picker} type="file" hidden aria-label="File for this complaint" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={add} />
      <Sheet open={Boolean(claim)} title="Ask for fraud assistance" onClose={() => setClaim(null)}>
        {claim ? (
          <form onSubmit={send} className="space-y-4 text-sm">
            <p className="text-slate-700">A voluntary payment from RideMate, up to ₹1,000 and never more than the loss you did not get back. It is not insurance, not a refund and not guaranteed. <a className="rm-link" href="/ridemate/policies/fraud-assistance" target="_blank" rel="noreferrer">Read the rules</a></p>
            <Field label="How much did you lose? (₹)"><input required type="number" min="1" step="0.01" value={claim.amount} onChange={(e) => setClaim({ ...claim, amount: e.target.value })} className="rm-input" /></Field>
            <Field label="How did it happen, and what did you already get back?"><textarea required minLength={20} maxLength={2000} rows={4} value={claim.statement} onChange={(e) => setClaim({ ...claim, statement: e.target.value })} className="rm-input" /></Field>
            <Field label="Police or cybercrime complaint number (if you have one)"><input maxLength={100} value={claim.police} onChange={(e) => setClaim({ ...claim, police: e.target.value })} className="rm-input" /></Field>
            {claim.error ? <Notice tone="red" role="alert">{claim.error}</Notice> : null}
            <Button type="submit" busy={busy} className="w-full">Send request</Button>
          </form>
        ) : null}
      </Sheet>
    </>
  );
}

export const ACTIONS = {
  warning: 'Warning', temporary_restriction: 'Temporary restriction', publishing_restriction: 'You cannot offer rides', booking_restriction: 'You cannot book rides', temporary_suspension: 'Temporary suspension', permanent_suspension: 'Permanent suspension',
  vehicle_removal: 'Vehicle removed', verification_revocation: 'Verification withdrawn',
};
export function MyDecisions({ actions, onChange }) {
  const [now] = useState(() => Date.now());
  if (!actions.length) return null;
  async function appeal(a) {
    const details = await ask({ title: 'Ask us to look again', text: 'Tell us what is wrong or what we do not know yet. A reviewer reads it and answers here.', input: { label: 'What should we know?', long: true, min: 20, max: 2000 }, confirm: 'Send' });
    if (!details) return;
    const { error } = await submitRideAppeal(a.id, details);
    if (error) toast.error(error); else { toast.success('Sent. We look at it again.'); onChange(); }
  }
  return (
    <Card title="Decisions about your account" id="decisions" className="scroll-mt-20 lg:col-span-2">
      <ul className="-my-1 divide-y divide-slate-100 text-sm">
        {actions.map((a) => {
          const over = Boolean(a.lifted_at) || (a.ends_at && new Date(a.ends_at) < now);
          return (
            <li key={a.id} className="py-3">
              <div className="flex items-start justify-between gap-3"><span className="font-semibold text-ink">{ACTIONS[a.action]}{a.vehicle ? `: ${a.vehicle}` : ''}</span><Badge tone={over ? 'grey' : a.action === 'warning' ? 'amber' : 'red'}>{over ? 'Ended' : a.ends_at ? `Until ${formatDay(a.ends_at)}` : a.action === 'warning' ? 'For your information' : 'Active'}</Badge></div>
              <p className="mt-1 text-slate-700">{a.reason}</p>
              <p className="mt-1 text-slate-600">{a.action_reference}, {formatDay(a.created_at)}</p>
              {a.appeal ? <p className="mt-2 rounded-xl bg-slate-50 p-3 text-slate-700">{a.appeal.status === 'OPEN' ? 'We are looking at it again.' : <><strong className="text-ink">{a.appeal.status === 'ACCEPTED' ? 'We changed the decision:' : 'The decision stays:'}</strong> {a.appeal.note}</>}</p> : null}
              {!over && a.appeal?.status !== 'OPEN' ? <Button small variant="secondary" className="mt-2" onClick={() => appeal(a)}>Ask us to look again</Button> : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
