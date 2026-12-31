import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { Pages, usePages } from './RideAdminPanels';
import { ACTIONS } from './RideMyComplaints';
import { Badge, Button, Field, Notice, Skeleton, ask, useLoad } from './ui';
import { confirmInsurance, decideAppeal, getAccountActions, getInsuranceStatus, getPolicyAcceptances, liftAccountAction, takeAccountAction } from '../../services/ridePolicyService';
import { formatDay, formatRideTime } from '../../utils/rideFormat';

const NAMES = { ...ACTIONS, publishing_restriction: 'Cannot offer rides', booking_restriction: 'Cannot book rides', authority_referral: 'Reported to an authority' };
const TIMED = ['temporary_restriction', 'publishing_restriction', 'booking_restriction', 'temporary_suspension'];
const MUST_END = ['temporary_restriction', 'temporary_suspension'];
const HINT = {
  warning: 'Nothing is blocked. The member reads your reason.', temporary_restriction: 'No offering, booking or requesting until the date.', temporary_suspension: 'Their rides are cancelled now. The account opens again by itself.',
  permanent_suspension: 'Their rides are cancelled now. Only a reviewer can bring them back.', vehicle_removal: 'No rides with this vehicle until you approve it again.',
  verification_revocation: 'Identity and licence have to be checked again.', authority_referral: 'Only noted here. The member is not told. Contact the authority yourself.',
};
const STEP = { join: 'Joined', driver: 'Driver Agreement', vehicle: 'Added a vehicle', publish: 'Published a ride', booking: 'Booked a seat', payment: 'Paid', complaint: 'Sent a complaint' };
const COVER = { confirmed: ['green', 'Cover confirmed by the insurer'], not_confirmed: ['amber', 'Cover not confirmed'] };
const DOCUMENT = { none: 'No insurance document', submitted: 'Document submitted, not read yet', reviewed: 'Document read by a person', not_valid: 'Document not valid' };

export function ActionCard({ a, withName, onChange }) {
  const [busy, setBusy] = useState(false);
  const appeal = a.appeals.find((p) => p.status === 'OPEN');
  async function run(action, done) { setBusy(true); const { error } = await action(); setBusy(false); if (error) toast.error(error); else { toast.success(done); onChange(); } }
  async function lift() {
    const reason = await ask({ title: 'End this decision?', input: { label: 'Why?', min: 10, long: true }, confirm: 'End it' });
    if (reason) run(() => liftAccountAction(a.id, reason), 'The decision has ended');
  }
  async function decide(ok) {
    const note = await ask({ title: ok ? 'Change the decision?' : 'Keep the decision?', text: ok ? 'The decision ends at once. The member reads your answer.' : 'The member reads your answer.', input: { label: 'Answer to the member', min: 10, max: 1000, long: true }, confirm: ok ? 'Change it' : 'Keep it' });
    if (note) run(() => decideAppeal(appeal.id, ok, note), 'The member was told');
  }
  return (
    <article className="rounded-2xl bg-white p-4 text-sm ring-1 ring-inset ring-slate-200">
      <div className="flex flex-wrap items-center gap-2"><strong className="text-ink">{NAMES[a.action]}{a.vehicle ? `: ${a.vehicle}` : ''}</strong><Badge tone={a.active ? 'red' : 'grey'}>{a.lifted_at ? 'Ended' : a.active ? (a.ends_at ? `Until ${formatDay(a.ends_at)}` : 'Active') : 'Noted'}</Badge>{withName ? <span className="text-slate-700">{a.member}</span> : null}</div>
      <p className="mt-2 text-ink">{a.reason}</p>
      <p className="mt-1 text-slate-600">Evidence: {a.evidence}</p>
      <p className="mt-1 text-slate-600">{a.action_reference}{a.report_reference ? `, complaint ${a.report_reference}` : ''}, by {a.by ?? 'a reviewer'}, {formatRideTime(a.created_at)}</p>
      {a.lift_reason ? <p className="mt-1 text-slate-600">Ended: {a.lift_reason}</p> : null}
      {a.appeals.map((p) => <p key={p.id} className="mt-2 rounded-xl bg-slate-50 p-3 text-slate-700"><strong className="text-ink">The member says:</strong> {p.details}{p.decision_note ? <><br /><strong className="text-ink">{p.status === 'ACCEPTED' ? 'Changed:' : 'Kept:'}</strong> {p.decision_note}</> : null}</p>)}
      <div className="mt-3 flex flex-wrap gap-2">
        {appeal ? <><Button small variant="dark" disabled={busy} onClick={() => decide(true)}>Change the decision</Button><Button small variant="secondary" disabled={busy} onClick={() => decide(false)}>Keep the decision</Button></> : null}
        {a.active && !appeal ? <Button small variant="secondary" disabled={busy} onClick={lift}>End it now</Button> : null}
      </div>
    </article>
  );
}

export function RideAppealsPanel() {
  const [state, load] = usePages(useCallback((offset) => getAccountActions(null, offset), []));
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">Members who ask us to look again. A reviewer cannot answer about their own decision when there is another reviewer.</p>
      <Pages state={state} load={load} empty="Nobody is waiting for an answer.">{(a) => <ActionCard key={a.id} a={a} withName onChange={load} />}</Pages>
    </div>
  );
}

const loadConduct = async (userId) => {
  const [a, p, i] = await Promise.all([getAccountActions(userId), getPolicyAcceptances(userId), getInsuranceStatus(userId)]);
  return { data: { actions: a.data, accepted: p.data, insurance: i.data }, error: a.error || p.error || i.error };
};
// Part of the member sheet: insurance status, decisions about the account, and what the member has accepted.
export default function RideAdminConduct({ member, onChange }) {
  const { loading, data, error, reload } = useLoad(useCallback(() => loadConduct(member.user_id), [member.user_id]));
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Skeleton n={1} className="h-24" />;
  if (error) return <Notice tone="red">{error}</Notice>;
  const refresh = async () => { await reload(); onChange(); };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    const f = form;
    const reason = f.reason.trim();
    if (!await ask({ title: `${NAMES[f.action]} for ${member.name}?`, text: `${HINT[f.action] ?? 'The member is told at once.'} The record cannot be changed later.`, confirm: 'Save decision', danger: true })) return;
    setBusy(true);
    const { error: failed } = await takeAccountAction({ userId: member.user_id, action: f.action, reason, evidence: f.evidence.trim(), days: TIMED.includes(f.action) ? Number(f.days) : null, vehicleId: f.action === 'vehicle_removal' ? f.vehicle : null });
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    setForm(null); toast.success('Decision saved'); refresh();
  }
  async function insurer(i, ok) {
    const source = await ask({ title: ok ? 'The insurer confirmed the policy?' : 'Not confirmed?', text: ok ? 'Only if the insurer itself told you. The document alone is not a confirmation.' : 'Members see "not confirmed".', input: { label: 'Who answered, how and when?', min: 10, long: true }, confirm: 'Continue' });
    if (!source) return;
    const passengers = ok ? Boolean(await ask({ title: 'Did the insurer say that passengers are covered?', confirm: 'Yes, passengers too', cancel: 'No, or not asked' })) : null;
    const { error: failed } = await confirmInsurance(i.document_id, ok, passengers, source);
    if (failed) toast.error(failed); else { toast.success('Saved'); reload(); }
  }
  const vehicle = (id) => member.vehicles.find((v) => v.id === id);
  return (
    <>
      {data.insurance.length ? (
        <section><h3 className="font-semibold text-ink">Insurance</h3>
          <ul className="mt-2 space-y-2 text-sm">{data.insurance.map((i) => (
            <li key={i.vehicle_id} className="rounded-2xl bg-slate-50 p-4"><p className="font-semibold text-ink">{vehicle(i.vehicle_id)?.vehicle ?? 'Vehicle'}</p>
              <p className="mt-1 flex flex-wrap gap-2"><Badge tone={i.document === 'reviewed' ? 'blue' : 'grey'}>{DOCUMENT[i.document]}</Badge><Badge tone={COVER[i.cover][0]}>{COVER[i.cover][1]}{i.cover === 'confirmed' ? (i.passengers ? ', with passengers' : ', passengers not confirmed') : ''}</Badge></p>
              {i.source ? <p className="mt-2 text-slate-600">{i.source}, {formatDay(i.confirmed_at)}</p> : null}
              {i.document === 'reviewed' ? <div className="mt-3 flex flex-wrap gap-2"><Button small variant="secondary" onClick={() => insurer(i, true)}>Insurer confirmed</Button><Button small variant="quiet" onClick={() => insurer(i, false)}>Not confirmed</Button></div> : null}
            </li>))}</ul>
        </section>
      ) : null}
      <section>
        <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-ink">Decisions about the account</h3>{form ? null : <Button small variant="secondary" onClick={() => setForm({ action: 'warning', reason: '', evidence: '', days: '7', vehicle: '' })}>Take a decision</Button>}</div>
        {form ? (
          <form onSubmit={save} className="mt-3 space-y-3 rounded-2xl bg-slate-50 p-4">
            <Field label="Decision" hint={HINT[form.action]}><select value={form.action} onChange={set('action')} className="rm-input">{Object.entries(NAMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {TIMED.includes(form.action) ? <Field label="For how many days?" hint={MUST_END.includes(form.action) ? '1 to 365' : '1 to 365. Leave it empty if you end it yourself.'}><input type="number" min="1" max="365" required={MUST_END.includes(form.action)} value={form.days} onChange={set('days')} className="rm-input" /></Field> : null}
            {form.action === 'vehicle_removal' ? <Field label="Vehicle"><select required value={form.vehicle} onChange={set('vehicle')} className="rm-input"><option value="">Choose</option>{member.vehicles.filter((v) => v.is_active).map((v) => <option key={v.id} value={v.id}>{v.vehicle}, {v.registration}</option>)}</select></Field> : null}
            <Field label={form.action === 'authority_referral' ? 'Why, and to which authority?' : 'Reason, the member reads this'}><textarea required minLength={10} maxLength={1000} rows={2} value={form.reason} onChange={set('reason')} className="rm-input" /></Field>
            <Field label="Evidence, only reviewers read this" hint="A complaint alone is not proof. Write what you checked, with references."><textarea required minLength={10} maxLength={2000} rows={2} value={form.evidence} onChange={set('evidence')} className="rm-input" /></Field>
            <div className="flex gap-2"><Button small type="submit" busy={busy}>Continue</Button><Button small variant="quiet" onClick={() => setForm(null)}>Close</Button></div>
          </form>
        ) : null}
        {data.actions.length ? <div className="mt-3 space-y-3">{data.actions.map((a) => <ActionCard key={a.id} a={a} onChange={refresh} />)}</div> : form ? null : <p className="mt-2 text-sm text-slate-600">No decisions.</p>}
      </section>
      <details className="rm-card p-4 text-sm"><summary className="cursor-pointer font-semibold text-ink">Policies accepted ({data.accepted.length})</summary>
        <ul className="mt-3 divide-y divide-slate-100">{data.accepted.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="font-semibold text-ink">{STEP[p.context]}{p.reference ? `, ${p.reference}` : ''}</span><span className="text-slate-600">{p.policy_version}, {formatRideTime(p.accepted_at)}</span></li>)}</ul>
      </details>
    </>
  );
}
