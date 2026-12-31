import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import { ReviewBadge, sayAction } from './RideAdminList';
import { MEMBER_CATEGORY } from './RideDetailsForm';
import { Badge, Button, CheckRow, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';
import { confirmRideMemberPhone, getRideAdminMember } from '../../services/rideBookingService';
import { ID_TYPES, formatDocCategory, getRideDocSignedUrl } from '../../services/rideDocumentService';
import { cancelRideDocumentRequest, claimRideDocument, reinstateRideMember, requestRideDocument, reviewRideDocument, reviewRideMembership, reviewRideVehicle, suspendRideMember } from '../../services/rideVerificationService';
import { VEHICLE_LABELS, formatDay, formatRideTime, istDate } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { CHECK_STATUS, ITEMS } from '../../utils/rideOnboarding';

const CHECK = {
  identity_age: 'Is it a government ID? Are name, birth date and photo the same as below? For an Aadhaar: are only the last 4 digits visible?', profile_photo: 'Is it one clear face, and the same person as on the ID?', college_id: 'Are name, college and roll number the same as below? Is the card still valid?',
  driving_licence: 'Is it the same person as on the ID? Do number, classes and end date match what was entered?', rc: 'Do plate, model, colour, seats and fuel match? Is it a private vehicle? Is the owner this member, or is there a written permission?',
  insurance: 'Is it for this number plate? Does the end date match?', pollution: 'Is it for this number plate and still valid?', vehicle_photo: 'Can you read the number plate? Do type and colour match? Is the code in the picture?', additional: 'Is it what you asked for?',
};
const HAS_DATE = ['driving_licence', 'rc', 'insurance', 'pollution', 'college_id'];
const reasonFor = (title, confirm, text = 'The member sees your reason.') => ask({ title, text, input: { label: 'Reason', hint: 'Say what is wrong and what to send instead.', min: 5, long: true }, confirm, danger: true });
const showDate = (d) => formatDay(`${d}T12:00:00+05:30`);

// The link opens for 60 seconds only, so it is fetched when the reviewer opens the document and never kept.
function Preview({ doc, name }) {
  const [state, setState] = useState({ url: '', error: '' });
  const open = useCallback(async () => { setState({ url: '', error: '' }); const { data, error } = await getRideDocSignedUrl(doc.id); setState({ url: data?.signed_url ?? '', error: error || (data?.signed_url ? '' : 'The document could not be opened.') }); }, [doc.id]);
  useEffect(() => { open(); }, [open]);
  if (state.error) return <Failed message={state.error} onRetry={open} />;
  if (!state.url) return <Skeleton n={1} className="h-72" />;
  return (
    <div>
      {doc.mime_type === 'application/pdf' ? <iframe title={name} src={state.url} className="h-[60vh] w-full rounded-xl border border-slate-200 bg-white" /> : <img src={state.url} alt={`${name} sent by the member`} className="max-h-[60vh] w-full rounded-xl border border-slate-200 bg-slate-100 object-contain" />}
      <a href={state.url} target="_blank" rel="noreferrer" className="rm-link mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-sm"><ExternalLink className="h-4 w-4" aria-hidden="true" />Open in a new tab (works for 60 seconds)</a>
    </div>
  );
}

const Facts = ({ rows }) => <dl className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-slate-600">{k}</dt><dd className="min-w-0 break-words font-semibold text-ink">{v}</dd></div>)}</dl>;

// What the member typed, next to the picture, so the reviewer compares instead of remembering.
function entered(doc, m, v) {
  const plate = v && ['Number plate', formatRegistrationNumber(v.registration)];
  return {
    identity_age: [['Name', m.legal_name], ['Born', m.date_of_birth && showDate(m.date_of_birth)], ['ID', ID_TYPES[doc.doc_type]]], profile_photo: [['Name', m.legal_name]],
    college_id: [['Name', m.legal_name], ['College', m.student?.college_name], ['Roll number', m.student?.roll_number], ['Course', m.student && `${m.student.course}, year ${m.student.academic_year}`], ['Finishes', m.student?.graduation_year]],
    driving_licence: [['Name', m.legal_name], ['Number', doc.number], ['Classes', doc.classes?.join(', ')], ['Born', m.date_of_birth && showDate(m.date_of_birth)]],
    vehicle_photo: [plate, ['Vehicle', v?.vehicle], ['Code', doc.code ?? 'No code was started']],
  }[doc.category] ?? [plate, ['Vehicle', v?.vehicle], ['Year', v?.year], ['Fuel', v?.fuel], ['Seats', v?.capacity], ['Owner here', m.legal_name]].filter(Boolean);
}

function Document({ doc, member, vehicle, open, onOpen, busy, run }) {
  const name = formatDocCategory(doc.category, doc.side);
  const late = Boolean(doc.expires_at) && doc.expires_at < istDate();
  const waiting = ['pending', 'under_review'].includes(doc.status);
  async function approve() {
    const dated = HAS_DATE.includes(doc.category) && doc.side !== 'back';
    const answer = await ask({ title: `Approve the ${name}?`, text: CHECK[doc.category], confirm: 'Yes, approve', ...(dated ? { input: { label: 'Valid until', type: 'date', value: doc.expires_at ?? '', min: 10, hint: 'Read it on the document, not on this page.' } } : {}) });
    if (answer) run(() => reviewRideDocument(doc.id, 'approved', null, dated ? answer : null), 'Document approved');
  }
  async function refuse(decision, title, confirm) { const reason = await reasonFor(title, confirm); if (reason) run(() => reviewRideDocument(doc.id, decision, reason), 'The member is told'); }
  return (
    <li className="py-3">
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-[44px] w-full items-center gap-3 rounded-lg text-left text-sm hover:text-action-700">
        <FileText className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block font-semibold">{name}{doc.corrected ? ' (corrected)' : ''}</span><span className={late ? 'font-semibold text-rose-700' : 'text-slate-600'}>{doc.expires_at ? `${late ? 'Ended' : 'Valid until'} ${showDate(doc.expires_at)}` : `Sent ${formatDay(doc.created_at)}`}{doc.reviewer && waiting ? `. With ${doc.reviewer}` : ''}</span></span><ReviewBadge status={doc.status} />
      </button>
      {open ? (
        <div className="mt-3 space-y-3">
          {doc.also_used ? <Notice tone="red" title="Used in another account">The same file or licence number was sent by another member. Look closely before you approve.</Notice> : null}
          <Preview doc={doc} name={name} />
          <Facts rows={entered(doc, member, vehicle)} />
          <p className="text-sm text-slate-700">{CHECK[doc.category]}</p>
          {doc.reason ? <p className="text-sm text-slate-700">Reason: {doc.reason}</p> : null}
          <div className="flex flex-wrap gap-2">
            {doc.status === 'pending' ? <Button small variant="secondary" disabled={busy} onClick={() => run(() => claimRideDocument(doc.id), 'You are checking this one')}>Start checking</Button> : null}
            {['approved', 'expired'].includes(doc.status) ? null : <Button small variant="dark" busy={busy} disabled={late} onClick={approve}>{doc.status === 'suspended' ? 'Approve again' : 'Approve'}</Button>}
            {waiting ? <Button small variant="secondary" disabled={busy} onClick={() => refuse('resubmission_required', 'Ask for a better copy?', 'Send back')}>Send back</Button> : null}
            {waiting ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => refuse('rejected', 'Reject this document?', 'Reject')}>Reject</Button> : null}
            {doc.status === 'approved' ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => refuse('suspended', 'Suspend this approval?', 'Suspend')}>Suspend</Button> : null}
          </div>
          {late ? <p className="text-sm text-rose-700">This document has ended and cannot be approved.</p> : null}
        </div>
      ) : null}
    </li>
  );
}

const PERSONAL = ['identity', 'profile_photo', 'college_id', 'driving_licence', 'additional'];
const VEHICLE = ['photo_front', 'photo_rear', 'photo_side', 'rc', 'insurance', 'pollution', 'additional'];
// Ask for one more paper or a fresh photo. The member gets a notice, and nothing is approved until it arrives.
function AskForDocument({ member, vehicle = null, busy, run }) {
  const [form, setForm] = useState(null);
  if (!form) return <Button small variant="quiet" disabled={busy} onClick={() => setForm({ item: '', text: '', code: true })}>Ask for a document</Button>;
  const item = ITEMS[form.item];
  return (
    <form className="mt-2 w-full space-y-3 rounded-2xl bg-slate-50 p-4" onSubmit={(e) => { e.preventDefault(); setForm(null); run(() => requestRideDocument({ userId: member.user_id, vehicleId: vehicle?.id ?? null, category: item.category, side: item.side ?? null, instructions: form.text.trim(), needsCode: item.category === 'vehicle_photo' && form.code }), 'The member is told'); }}>
      <Field label="What do you need?"><select value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} className="rm-input"><option value="">Choose</option>{(vehicle ? VEHICLE : PERSONAL).map((k) => <option key={k} value={k}>{ITEMS[k].label}</option>)}</select></Field>
      <Field label="Tell the member what to send"><textarea rows={2} maxLength={500} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} className="rm-input" /></Field>
      {item?.category === 'vehicle_photo' ? <CheckRow checked={form.code} onChange={(code) => setForm({ ...form, code })} label="Only accept it with today's code" /> : null}
      <div className="flex gap-2"><Button small type="submit" disabled={!item || form.text.trim().length < 5}>Ask</Button><Button small variant="quiet" onClick={() => setForm(null)}>Close</Button></div>
    </form>
  );
}

const missing = (checks, skip) => checks.filter((c) => c.required && c.status !== 'approved' && c.item !== skip).map((c) => (ITEMS[c.item]?.label ?? c.item).toLowerCase());

// Everything about one person in one place, so no decision is made without the papers.
export default function RideAdminMember({ userId, documentId, onClose, onChange }) {
  const { loading, data: m, error, reload } = useLoad(useCallback(() => getRideAdminMember(userId), [userId]));
  const [opened, setOpened] = useState(documentId);
  const [busy, setBusy] = useState(false);

  async function run(action, done) {
    setBusy(true);
    const { error: failed } = await action();
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success(done);
    await reload();
    onChange();
  }
  const documents = (vehicle) => {
    const list = m.documents.filter((d) => (d.vehicle_id ?? null) === (vehicle?.id ?? null));
    return list.length ? <ul className="divide-y divide-slate-100">{list.map((d) => <Document key={d.id} doc={d} member={m} vehicle={vehicle} open={opened === d.id} onOpen={() => setOpened(opened === d.id ? null : d.id)} busy={busy} run={run} />)}</ul> : <p className="py-3 text-sm text-slate-600">No documents sent.</p>;
  };
  const requests = (vehicleId) => m.requests.filter((r) => (r.vehicle_id ?? null) === vehicleId).map((r) => (
    <Notice key={r.id} tone="amber" className="mt-2" title={`You asked for: ${formatDocCategory(r.category, r.side)}`} action={<Button small variant="secondary" disabled={busy} onClick={async () => { const reason = await reasonFor('Withdraw this request?', 'Withdraw', 'The member does not have to send it any more.'); if (reason) run(() => cancelRideDocumentRequest(r.id, reason), 'Withdrawn'); }}>Withdraw</Button>}>{r.instructions}</Notice>
  ));
  async function phone() {
    const note = await ask({ title: 'Confirm this phone number?', text: `Call ${m.phone} and check that ${m.name} answers.`, input: { label: 'How did you check it?', min: 5 }, confirm: 'Confirm number' });
    if (note) run(() => confirmRideMemberPhone(m.user_id, note), 'Phone confirmed');
  }
  async function member(ok) {
    const reason = ok ? await ask({ title: `Approve ${m.name}?`, text: 'They become a verified member and can book rides when they open.', confirm: 'Yes, approve' }) : await reasonFor('Reject this member?', 'Reject');
    if (reason) run(() => reviewRideMembership(m.user_id, ok ? 'active' : 'rejected', ok ? 'Approved' : reason), ok ? 'Member approved' : 'Member rejected');
  }
  async function vehicle(v, decision, title, confirm) {
    const reason = decision === 'approved' ? await ask({ title, text: 'Compare the plate, model, colour and seats of all papers and photos once more.', confirm }) : await reasonFor(title, confirm);
    if (reason) run(() => reviewRideVehicle(v.id, decision, decision === 'approved' ? 'Approved' : reason), 'Decision saved');
  }
  async function suspend(on) {
    const reason = await ask(on ? { title: `Suspend ${m.name}?`, text: 'Their rides are cancelled and they cannot use RideMate until you bring them back.', input: { label: 'Reason', min: 5 }, confirm: 'Suspend', danger: true } : { title: `Bring back ${m.name}?`, text: 'If anything is missing or has ended, they are pending again.', input: { label: 'Reason', min: 5 }, confirm: 'Bring back' });
    if (reason) run(() => (on ? suspendRideMember : reinstateRideMember)(m.user_id, reason), on ? 'Member suspended' : 'Member is back');
  }

  const open = m ? [...missing(m.checks.filter((c) => ['profile', 'identity', 'profile_photo', 'phone'].includes(c.item))), ...(m.requests.some((r) => !r.vehicle_id) ? ['a document you asked for'] : [])] : [];
  return (
    <Sheet open wide title={m?.name ?? 'Member'} onClose={onClose}>
      {loading ? <Skeleton n={3} className="h-28" /> : !m ? <Failed message={error} onRetry={reload} /> : (
        <div className="space-y-6">
          <section aria-label="Member">
            <div className="flex flex-wrap items-center gap-2"><ReviewBadge status={m.status} />{m.reports ? <Badge tone="red">{m.reports} report{m.reports > 1 ? 's' : ''}</Badge> : null}<span className="text-sm text-slate-600">Joined {formatDay(m.created_at)}</span></div>
            <div className="mt-3"><Facts rows={[['Full name', m.legal_name || 'Not filled in'], ['Born', m.date_of_birth && showDate(m.date_of_birth)], ['Lives in', m.city && `${m.city}, ${m.state}`], ['Is a', MEMBER_CATEGORY[m.category]?.toLowerCase()], ['E-mail', m.email]]} /></div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">{m.phone ? <a href={`tel:${m.phone}`} className="rm-link inline-flex min-h-[40px] items-center gap-1.5"><Phone className="h-4 w-4" aria-hidden="true" />{m.phone}</a> : <span>No phone number on the profile</span>}{m.phone_verified_at ? <Badge tone="green">Phone confirmed</Badge> : m.phone ? <Button small variant="secondary" disabled={busy} onClick={phone}>Confirm phone</Button> : null}</div>
            {m.suspension_reason ? <Notice tone="red" className="mt-3" title="Suspended">{m.suspension_reason}</Notice> : null}
            <ul aria-label="Checks" className="mt-3 flex flex-wrap gap-2">{m.checks.filter((c) => c.item !== 'membership').map((c) => <li key={c.item}><Badge tone={CHECK_STATUS[c.status].tone}>{ITEMS[c.item].label}: {CHECK_STATUS[c.status].label.toLowerCase()}</Badge></li>)}</ul>
          </section>
          <section><h3 className="font-semibold text-ink">Personal documents</h3>{documents(null)}{requests(null)}<AskForDocument member={m} busy={busy} run={run} /></section>
          {['pending', 'rejected'].includes(m.status) ? (
            <section className="rounded-2xl bg-slate-50 p-4">
              <h3 className="font-semibold text-ink">Membership decision</h3>
              {open.length ? <p className="mt-1 text-sm text-slate-700">Still missing: {open.join(', ')}.</p> : null}
              <div className="mt-3 flex flex-wrap gap-2"><Button small variant="dark" busy={busy} disabled={Boolean(open.length)} onClick={() => member(true)}>Approve member</Button>{m.status === 'pending' ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => member(false)}>Reject member</Button> : null}</div>
            </section>
          ) : null}
          {m.vehicles.map((v) => {
            const gaps = [...missing(v.checks, 'details'), ...(v.year ? [] : ['the year it was made']), ...(m.requests.some((r) => r.vehicle_id === v.id) ? ['a document you asked for'] : [])];
            return (
              <section key={v.id}>
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-ink">{v.vehicle}, {formatRegistrationNumber(v.registration)}</h3>{v.is_active ? <ReviewBadge status={v.status} /> : <Badge>Removed</Badge>}</div>
                <p className="text-sm text-slate-600">{[VEHICLE_LABELS[v.vehicle_type], v.year, v.fuel, v.capacity && `${v.capacity} seats`].filter(Boolean).join(', ')}{v.ready ? '. The driver may publish rides with it.' : ''}{v.reason ? `. Reason: ${v.reason}` : ''}</p>
                {v.licence_fits === false ? <Notice tone="amber" className="mt-2">The approved licence has no class for this vehicle, so the driver cannot publish rides with it.</Notice> : null}
                {documents(v)}{requests(v.id)}
                {v.is_active ? (
                  <>
                    {v.status !== 'approved' && gaps.length ? <p className="mb-2 text-sm text-slate-700">Still missing: {gaps.join(', ')}.</p> : null}
                    <div className="flex flex-wrap gap-2">
                      {v.status === 'approved' ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => vehicle(v, 'suspended', 'Suspend this vehicle?', 'Suspend')}>Suspend vehicle</Button> : <Button small variant="dark" busy={busy} disabled={Boolean(gaps.length)} onClick={() => vehicle(v, 'approved', `Approve ${v.vehicle}?`, 'Yes, approve')}>{v.status === 'suspended' ? 'Approve vehicle again' : 'Approve vehicle'}</Button>}
                      {v.status === 'pending' ? <Button small variant="secondary" disabled={busy} onClick={() => vehicle(v, 'resubmission_required', 'Ask the owner to correct it?', 'Send back')}>Send back</Button> : null}
                      {['pending', 'resubmission_required'].includes(v.status) ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => vehicle(v, 'rejected', 'Reject this vehicle?', 'Reject')}>Reject vehicle</Button> : null}
                      <AskForDocument member={m} vehicle={v} busy={busy} run={run} />
                    </div>
                  </>
                ) : null}
              </section>
            );
          })}
          {m.history.length ? <section><h3 className="font-semibold text-ink">History</h3><ul className="mt-2 space-y-2 text-sm">{m.history.map((h) => <li key={`${h.action}${h.item}${h.created_at}`} className="flex flex-wrap justify-between gap-x-4"><span className="text-ink">{sayAction(h.action)}{h.item ? ` (${(ITEMS[h.item]?.label ?? formatDocCategory(h.item)).toLowerCase()})` : ''}{h.previous_status && h.new_status && h.previous_status !== h.new_status ? <span className="text-slate-600"> {sayAction(h.previous_status).toLowerCase()} → {sayAction(h.new_status).toLowerCase()}</span> : null}{h.reason ? <span className="text-slate-600">: {h.reason}</span> : null}</span><span className="text-slate-600">{h.actor ?? 'System'}, {formatRideTime(h.created_at)}</span></li>)}</ul></section> : null}
          {m.status === 'suspended' ? <Button variant="secondary" busy={busy} onClick={() => suspend(false)}>Bring member back</Button> : m.status === 'active' ? <Button variant="quiet" className="!text-rose-700" disabled={busy} onClick={() => suspend(true)}>Suspend member</Button> : null}
        </div>
      )}
    </Sheet>
  );
}
