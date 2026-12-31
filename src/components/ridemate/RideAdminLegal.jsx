import { useCallback, useState } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { Evidence, Pages, usePages } from './RideAdminPanels';
import { Badge, Button, Card, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';
import { decideFraudClaim, getFraudClaims, getRideCompliance, markFraudClaimPaid, setRideComplianceItem } from '../../services/ridePolicyService';
import { rupees } from '../../services/ridePaymentService';
import { getRideFlags } from '../../services/rideBookingService';
import { formatDay, formatRideTime } from '../../utils/rideFormat';

const FLAG = { public_rides_enabled: 'Public rides', payments_enabled: 'Live payments' };
const BASIS = { law: ['Locks a switch: the law asks for it', 'amber'], provider: ['Locks a switch: Razorpay asks for it', 'amber'], duty: ['Your duty, no lock', 'blue'], advice: ['Advice, no lock', 'grey'] };

export function RideLegalPanel() {
  const { loading, data, error, reload } = useLoad(getRideCompliance);
  const [form, setForm] = useState(null);
  if (loading) return <Skeleton n={3} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  async function save(e) {
    e.preventDefault();
    const { error: failed, data: done } = await setRideComplianceItem(form.key, true, form.reference.trim(), form.note.trim());
    if (failed) { toast.error(failed); return; }
    setForm(null); toast.success(done.documented ? 'Saved' : 'Removed'); reload();
  }
  async function takeBack(i) {
    const note = await ask({ title: `${i.title}: no longer valid?`, text: i.needed_for.length ? 'Everything that needs it is switched off at once.' : 'No switch depends on it.', input: { label: 'What changed? (optional)', optional: true, long: true }, confirm: 'Take it back', danger: true });
    if (note === null) return;
    const { data: done, error: failed } = await setRideComplianceItem(i.key, false, null, note);
    if (failed) toast.error(failed); else { toast.success(done.switched_off.length ? `Switched off: ${done.switched_off.map((f) => FLAG[f]).join(', ')}` : 'Saved'); reload(); }
  }
  return (
    <div className="space-y-5">
      <Notice tone="amber" title="This is your checklist, apart from Settings">Only two entries hold something back: the State licence or a written legal opinion (to open rides, and for live payments) and the written approval of Razorpay (for live payments). Nothing else stops a switch. The website cannot check whether a document is right. Record only what you really have, from the authority, lawyer or provider that gave it.</Notice>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{Object.entries(FLAG).map(([f, l]) => { const left = (data.missing[f] ?? []).length; return <div key={f} className="rm-card p-4 text-sm"><p className="font-semibold text-ink">{l}</p><p className={left ? 'text-amber-900' : 'text-emerald-800'}>{left ? `${left} still missing` : 'May be switched on'}</p></div>; })}</div>
      <Card>
        <ul className="-my-1 divide-y divide-slate-100 text-sm">{data.items.map((i) => {
          const done = i.status === 'documented';
          return (
            <li key={i.key} className="flex flex-wrap items-start gap-3 py-4">
              {done ? <Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" /> : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />}
              <div className="min-w-[14rem] flex-1"><p className="font-semibold text-ink">{i.title} <Badge tone={done ? 'green' : 'amber'}>{done ? 'On record' : 'Missing'}</Badge>{i.basis ? <> <Badge tone={BASIS[i.basis][1]}>{BASIS[i.basis][0]}</Badge></> : null}</p><p className="mt-1 text-slate-700">{i.detail}</p>
                {!done && i.evidence ? <p className="mt-1 text-slate-700"><strong className="text-ink">What you need:</strong> {i.evidence}</p> : null}{!done && i.steps ? <p className="mt-1 text-slate-700"><strong className="text-ink">How to get it:</strong> {i.steps}</p> : null}
                {i.needed_for.length ? <p className="mt-1 text-slate-600">Needed for: {i.needed_for.map((f) => FLAG[f].toLowerCase()).join(', ')}</p> : null}{done ? <p className="mt-1 text-slate-700"><strong className="text-ink">{i.reference}</strong>. {i.note} ({i.by ?? 'reviewer'}, {formatDay(i.updated_at)})</p> : null}</div>
              {done ? <Button small variant="quiet" className="!text-rose-700" onClick={() => takeBack(i)}>Take back</Button> : <Button small variant="secondary" onClick={() => setForm({ key: i.key, title: i.title, reference: '', note: '' })}>Record</Button>}
            </li>
          );
        })}</ul>
      </Card>
      <Sheet open={Boolean(form)} title={form?.title ?? ''} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            <Field label="Reference of the document" hint="For example a licence number, or the date and sender of a letter"><input required minLength={5} maxLength={200} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="rm-input" /></Field>
            <Field label="Note (optional)" hint="Who gave it, when, and what does it say?"><textarea maxLength={1000} rows={4} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save with my name</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}

const CLAIM = { SUBMITTED: ['amber', 'To decide'], APPROVED: ['blue', 'Approved, not paid'], REJECTED: ['grey', 'Declined'], PAID: ['green', 'Paid'] };
const DECLINE = { fabricated: 'Invented claim', duplicate: 'Already claimed', collusion: 'People worked together', unsupported: 'Loss cannot be shown', unrelated: 'Not a RideMate payment', recovered: 'Already recovered', misuse: 'Programme misused', other: 'Another reason' };
const paise = (v) => Math.round(Number(v || 0) * 100);
export function RideFraudPanel() {
  const [filter, setFilter] = useState('');
  const [state, load] = usePages(useCallback((offset) => getFraudClaims(filter, offset), [filter]));
  const { data: flags } = useLoad(useCallback(async () => ({ data: await getRideFlags(), error: null }), []));
  const [form, setForm] = useState(null);
  const max = form ? Math.max(0, Math.min(flags?.fraud_assistance_max_paise ?? 100000, paise(form.verified) - paise(form.recovered))) : 0;
  async function save(e) {
    e.preventDefault();
    const f = form;
    const { error } = await decideFraudClaim({ id: f.id, approve: f.approve, verified: paise(f.verified), recovered: paise(f.recovered), approved: f.approve ? paise(f.approved) : null, code: f.approve ? null : f.code, reason: f.reason.trim() });
    if (error) { toast.error(error); return; }
    setForm(null); toast.success('Decision saved. The member was told.'); load();
  }
  async function pay(c) {
    const reference = await ask({ title: `Did you send ${rupees(c.approved_paise)}?`, text: 'This page never sends money. Pay the member yourself first, then write the bank reference here.', input: { label: 'Payment reference (UTR)', min: 6, max: 60 }, confirm: 'Mark as paid' });
    if (!reference) return;
    const { error } = await markFraudClaimPaid(c.id, reference);
    if (error) toast.error(error); else { toast.success('Marked as paid'); load(); }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="space-y-4">
      <Notice tone={flags?.fraud_assistance_enabled ? 'blue' : 'amber'} title={flags?.fraud_assistance_enabled ? `Voluntary, at most ${rupees(flags.fraud_assistance_max_paise ?? 100000)} for one incident` : 'The programme is switched off'}>{flags?.fraud_assistance_enabled ? 'Never more than the checked loss that was not recovered. It is kept apart from refunds and driver payments, and it never replaces a refund that is due.' : 'Members cannot ask for assistance. It opens in Settings after the budget, the procedure and the policies are on record under Legal requirements.'}</Notice>
      <Field label="Show" className="max-w-xs"><select value={filter} onChange={(e) => setFilter(e.target.value)} className="rm-input"><option value="">All requests</option>{Object.entries(CLAIM).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Pages state={state} load={load} empty="No requests.">
        {(c) => (
          <article key={c.id} className="rm-card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><strong className="text-base text-ink">{c.claimant ?? 'Member'}</strong><Badge tone={CLAIM[c.status][0]}>{CLAIM[c.status][1]}</Badge><span className="ml-auto text-slate-600">{c.claim_reference}, {formatDay(c.created_at)}</span></div>
            <p className="mt-2 whitespace-pre-wrap break-words text-ink">{c.statement}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Complaint', c.report_reference], ['Booking', c.booking_reference], ['Reported account', c.reported ?? 'None'], ['Police or cybercrime', c.police_reference ?? 'Not given'],
              ['Claimed loss', rupees(c.claimed_paise)], ['Checked loss', c.verified_paise == null ? 'Not checked' : rupees(c.verified_paise)], ['Already recovered', c.recovered_paise == null ? 'Not checked' : rupees(c.recovered_paise)], ['Still open', c.remaining_paise == null || c.verified_paise == null ? 'Not checked' : rupees(c.remaining_paise)],
              ['Highest assistance', c.verified_paise == null ? `Up to ${rupees(flags?.fraud_assistance_max_paise ?? 100000)}` : rupees(c.maximum_paise)], ['Approved', c.approved_paise ? rupees(c.approved_paise) : 'Nothing'], ['Payment reference', c.payment_reference ?? 'None'], ['Paid through RideMate', c.payment ? `${rupees(c.payment.amount_paise)}, returned ${rupees(c.payment.refunded_paise)}` : 'No payment']]
              .map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="break-words font-semibold text-ink">{v}</dd></div>)}</dl>
            <Evidence files={c.evidence} />
            {c.decision_reason ? <p className="mt-3 text-slate-700"><strong className="text-ink">{c.reason_code ? `${DECLINE[c.reason_code]}: ` : 'Reason: '}</strong>{c.decision_reason} ({c.decided_by ?? 'reviewer'}, {formatRideTime(c.decided_at)})</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {c.status === 'SUBMITTED' ? <><Button small variant="dark" disabled={!flags?.fraud_assistance_enabled} onClick={() => setForm({ id: c.id, approve: true, verified: '', recovered: '0', approved: '', code: '', reason: '' })}>Approve</Button><Button small variant="secondary" onClick={() => setForm({ id: c.id, approve: false, verified: '', recovered: '0', approved: '', code: '', reason: '' })}>Decline</Button></> : null}
              {c.status === 'APPROVED' ? <Button small variant="dark" onClick={() => pay(c)}>I have paid it</Button> : null}
            </div>
            {c.history.length ? <details className="mt-3"><summary className="cursor-pointer font-semibold text-slate-700">History</summary><ul className="mt-2 space-y-1 text-slate-600">{c.history.map((h) => <li key={h.created_at}>{h.action === 'PAY_FRAUD_CLAIM' ? 'Marked as paid' : h.details.approved ? 'Approved' : 'Declined'}, {formatRideTime(h.created_at)}</li>)}</ul></details> : null}
          </article>
        )}
      </Pages>
      <Sheet open={Boolean(form)} title={form?.approve ? 'Approve assistance' : 'Decline assistance'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            <Field label="Checked loss (₹)" hint="What the evidence shows"><input required={form.approve} type="number" min="0" step="0.01" value={form.verified} onChange={set('verified')} className="rm-input" /></Field>
            <Field label="Already refunded, recovered or charged back (₹)"><input required type="number" min="0" step="0.01" value={form.recovered} onChange={set('recovered')} className="rm-input" /></Field>
            {form.approve ? <Field label="Assistance (₹)" hint={`At most ${rupees(max)}: the smaller of the limit in Settings and the loss that is still open`}><input required type="number" min="1" max={max / 100} step="0.01" value={form.approved} onChange={set('approved')} className="rm-input" /></Field>
              : <Field label="Reason"><select required value={form.code} onChange={set('code')} className="rm-input"><option value="">Choose</option>{Object.entries(DECLINE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
            <Field label="Explain the decision" hint="The member reads this if you decline"><textarea required minLength={10} maxLength={1000} rows={3} value={form.reason} onChange={set('reason')} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save decision</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
