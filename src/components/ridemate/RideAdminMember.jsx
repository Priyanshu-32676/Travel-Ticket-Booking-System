import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import { ReviewBadge, sayAction } from './RideAdminList';
import { Badge, Button, Failed, Notice, Sheet, Skeleton, ask, useLoad } from './ui';
import { confirmRideMemberPhone, getRideAdminMember } from '../../services/rideBookingService';
import { formatDocCategory, getRideDocSignedUrl } from '../../services/rideDocumentService';
import { reinstateRideMember, reviewRideDocument, reviewRideMembership, reviewRideVehicle, suspendRideMember } from '../../services/rideVerificationService';
import { VEHICLE_LABELS, formatDay, formatRideTime, istDate } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';

const CHECK = {
  identity_age: 'Is it a government ID? Do the name and photo fit? Is the person 18 or older?', driving_licence: 'Is the name the same as on the ID? Is the vehicle class allowed? Does the end date match the one entered?',
  rc: 'Do the number plate, model and seats match the vehicle? Is it a private vehicle?', insurance: 'Is it for this number plate? Does the end date match the one entered?', pollution: 'Is it for this number plate and still valid?', vehicle_photo: 'Can you read the number plate? Do type and colour match?',
};
const reject = (what) => ask({ title: `Reject ${what}?`, text: 'The member sees your reason and can send a corrected document.', input: { label: 'Reason', hint: 'Say what is wrong and what to send instead.', min: 3, long: true }, confirm: 'Reject', danger: true });

// The link opens for 60 seconds only, so it is fetched when the reviewer opens the document and never kept.
function Preview({ doc }) {
  const [state, setState] = useState({ url: '', error: '' });
  const open = useCallback(async () => { setState({ url: '', error: '' }); const { data, error } = await getRideDocSignedUrl(doc.id); setState({ url: data?.signed_url ?? '', error: error || (data?.signed_url ? '' : 'The document could not be opened.') }); }, [doc.id]);
  useEffect(() => { open(); }, [open]);
  if (state.error) return <Failed message={state.error} onRetry={open} />;
  if (!state.url) return <Skeleton n={1} className="h-72" />;
  return (
    <div>
      {doc.mime_type === 'application/pdf' ? <iframe title={formatDocCategory(doc.category)} src={state.url} className="h-[60vh] w-full rounded-xl border border-slate-200 bg-white" /> : <img src={state.url} alt={`${formatDocCategory(doc.category)} sent by the member`} className="max-h-[60vh] w-full rounded-xl border border-slate-200 bg-slate-100 object-contain" />}
      <a href={state.url} target="_blank" rel="noreferrer" className="rm-link mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-sm"><ExternalLink className="h-4 w-4" aria-hidden="true" />Open in a new tab (works for 60 seconds)</a>
    </div>
  );
}

function Document({ doc, open, onOpen, busy, run }) {
  const name = formatDocCategory(doc.category);
  const late = Boolean(doc.expires_at) && doc.expires_at < istDate();
  async function approve() { if (await ask({ title: `Approve the ${name}?`, text: CHECK[doc.category], confirm: 'Yes, approve' })) run(() => reviewRideDocument(doc.id, 'approved'), 'Document approved'); }
  async function refuse() { const reason = await reject('this document'); if (reason) run(() => reviewRideDocument(doc.id, 'rejected', reason), 'Document rejected'); }
  return (
    <li className="py-3">
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-[44px] w-full items-center gap-3 rounded-lg text-left text-sm hover:text-action-700">
        <FileText className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block font-semibold">{name}</span><span className={late ? 'font-semibold text-rose-700' : 'text-slate-600'}>{doc.expires_at ? `${late ? 'Ended' : 'Valid until'} ${formatDay(`${doc.expires_at}T12:00:00+05:30`)}` : `Sent ${formatDay(doc.created_at)}`}</span></span><ReviewBadge status={doc.status} />
      </button>
      {open ? (
        <div className="mt-3 space-y-3">
          <Preview doc={doc} />
          <p className="text-sm text-slate-700">{CHECK[doc.category]}</p>
          {doc.reason ? <p className="text-sm text-slate-700">Reason: {doc.reason}</p> : null}
          <div className="flex flex-wrap gap-2">{doc.status === 'approved' ? null : <Button small variant="dark" busy={busy} disabled={Boolean(late)} onClick={approve}>Approve</Button>}{doc.status === 'rejected' ? null : <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={refuse}>Reject</Button>}</div>
          {late ? <p className="text-sm text-rose-700">This document has ended and cannot be approved.</p> : null}
        </div>
      ) : null}
    </li>
  );
}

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
  const documents = (vehicleId) => {
    const list = m.documents.filter((d) => (d.vehicle_id ?? null) === vehicleId);
    return list.length ? <ul className="divide-y divide-slate-100">{list.map((d) => <Document key={d.id} doc={d} open={opened === d.id} onOpen={() => setOpened(opened === d.id ? null : d.id)} busy={busy} run={run} />)}</ul> : <p className="py-3 text-sm text-slate-600">No documents sent.</p>;
  };
  async function phone() {
    const note = await ask({ title: 'Confirm this phone number?', text: `Call ${m.phone} and check that ${m.name} answers.`, input: { label: 'How did you check it?', min: 5 }, confirm: 'Confirm number' });
    if (note) run(() => confirmRideMemberPhone(m.user_id, note), 'Phone confirmed');
  }
  async function member(ok) {
    const reason = ok ? await ask({ title: `Approve ${m.name}?`, text: 'They can then book rides. Their identity proof must already be approved.', confirm: 'Yes, approve' }) : await reject('this member');
    if (reason) run(() => reviewRideMembership(m.user_id, ok ? 'active' : 'rejected', ok ? 'Approved' : reason), ok ? 'Member approved' : 'Member rejected');
  }
  async function vehicle(v, ok) {
    const reason = ok ? await ask({ title: `Approve ${v.vehicle}?`, text: 'Check the registration certificate and insurance against the number plate first.', confirm: 'Yes, approve' }) : await reject('this vehicle');
    if (reason) run(() => reviewRideVehicle(v.id, ok ? 'approved' : 'rejected', ok ? 'Approved' : reason), ok ? 'Vehicle approved' : 'Vehicle rejected');
  }
  async function suspend(on) {
    const reason = await ask(on ? { title: `Suspend ${m.name}?`, text: 'They cannot use RideMate until you bring them back.', input: { label: 'Reason', min: 3 }, confirm: 'Suspend', danger: true } : { title: `Bring back ${m.name}?`, input: { label: 'Reason', min: 3 }, confirm: 'Bring back' });
    if (reason) run(() => (on ? suspendRideMember : reinstateRideMember)(m.user_id, reason), on ? 'Member suspended' : 'Member is back');
  }

  const idReady = m?.documents.some((d) => d.category === 'identity_age' && d.status === 'approved');
  return (
    <Sheet open wide title={m?.name ?? 'Member'} onClose={onClose}>
      {loading ? <Skeleton n={3} className="h-28" /> : !m ? <Failed message={error} onRetry={reload} /> : (
        <div className="space-y-6">
          <section aria-label="Member">
            <div className="flex flex-wrap items-center gap-2"><ReviewBadge status={m.status} />{m.reports ? <Badge tone="red">{m.reports} report{m.reports > 1 ? 's' : ''}</Badge> : null}<span className="text-sm text-slate-600">Joined {formatDay(m.created_at)}</span></div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">{m.phone ? <a href={`tel:${m.phone}`} className="rm-link inline-flex min-h-[40px] items-center gap-1.5"><Phone className="h-4 w-4" aria-hidden="true" />{m.phone}</a> : <span>No phone number on the profile</span>}{m.phone_verified_at ? <Badge tone="green">Phone confirmed</Badge> : m.phone ? <Button small variant="secondary" disabled={busy} onClick={phone}>Confirm phone</Button> : null}</div>
            {m.suspension_reason ? <Notice tone="red" className="mt-3" title="Suspended">{m.suspension_reason}</Notice> : null}
          </section>
          <section><h3 className="font-semibold text-ink">Personal documents</h3>{documents(null)}</section>
          {['pending', 'rejected'].includes(m.status) ? (
            <section className="rounded-2xl bg-slate-50 p-4">
              <h3 className="font-semibold text-ink">Membership decision</h3>
              {idReady && m.phone_verified_at ? null : <p className="mt-1 text-sm text-slate-700">Still missing: {[idReady ? '' : 'an approved identity proof', m.phone_verified_at ? '' : 'a confirmed phone'].filter(Boolean).join(' and ')}.</p>}
              <div className="mt-3 flex flex-wrap gap-2"><Button small variant="dark" busy={busy} disabled={!idReady} onClick={() => member(true)}>Approve member</Button>{m.status === 'pending' ? <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => member(false)}>Reject member</Button> : null}</div>
            </section>
          ) : null}
          {m.vehicles.map((v) => (
            <section key={v.id}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-ink">{v.vehicle}, {formatRegistrationNumber(v.registration)}</h3>{v.is_active ? <ReviewBadge status={v.status} /> : <Badge>Removed</Badge>}</div>
              <p className="text-sm text-slate-600">{VEHICLE_LABELS[v.vehicle_type]}{v.ready ? '. The driver may publish rides with it.' : ''}{v.reason ? `. Reason: ${v.reason}` : ''}</p>
              {documents(v.id)}
              {v.is_active ? <div className="flex flex-wrap gap-2">{v.status === 'approved' ? null : <Button small variant="dark" busy={busy} disabled={!['rc', 'insurance'].every((c) => m.documents.some((d) => d.vehicle_id === v.id && d.category === c && d.status === 'approved'))} onClick={() => vehicle(v, true)}>Approve vehicle</Button>}{v.status === 'rejected' ? null : <Button small variant="secondary" className="!text-rose-700" disabled={busy} onClick={() => vehicle(v, false)}>Reject vehicle</Button>}</div> : null}
              {v.is_active && v.status !== 'approved' ? <p className="mt-2 text-sm text-slate-600">Approve the registration certificate and the insurance first.</p> : null}
            </section>
          ))}
          {m.history.length ? <section><h3 className="font-semibold text-ink">History</h3><ul className="mt-2 space-y-2 text-sm">{m.history.map((h) => <li key={`${h.action}${h.created_at}`} className="flex flex-wrap justify-between gap-x-4"><span className="text-ink">{sayAction(h.action)}{h.reason ? <span className="text-slate-600">: {h.reason}</span> : null}</span><span className="text-slate-600">{formatRideTime(h.created_at)}</span></li>)}</ul></section> : null}
          {m.status === 'suspended' ? <Button variant="secondary" busy={busy} onClick={() => suspend(false)}>Bring member back</Button> : m.status === 'active' ? <Button variant="quiet" className="!text-rose-700" disabled={busy} onClick={() => suspend(true)}>Suspend member</Button> : null}
        </div>
      )}
    </Sheet>
  );
}
