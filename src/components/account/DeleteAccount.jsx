import { useState } from 'react';
import toast from 'react-hot-toast';
import { AskHost, ask, useLoad } from '../ridemate/ui';
import { HOLDS, getMyAccountDeletion, requestAccountDeletion, withdrawAccountDeletion } from '../../services/accountService';
import { formatDate } from '../../utils/formatters';

// For a signed-in customer: ask for the deletion of the account, see what still holds it up, or take the request back.
export default function DeleteAccount() {
  const { loading, data, error, reload } = useLoad(getMyAccountDeletion);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!await ask({ title: 'Delete your account?', text: 'We remove your name, phone number, e-mail address and saved data, and you cannot sign in any more. This cannot be undone. Until we have done it you can take the request back.', confirm: 'Send request', cancel: 'Keep my account', danger: true })) return;
    setBusy(true);
    const { data: sent, error: failed } = await requestAccountDeletion(reason.trim());
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success(`Request ${sent.reference} is sent.`); setReason(''); reload();
  }
  async function takeBack() {
    setBusy(true);
    const { error: failed } = await withdrawAccountDeletion();
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success('Your account stays.'); reload();
  }
  if (loading) return <div className="skeleton h-24 rounded-lg" />;
  if (error) return <p role="alert" className="text-sm text-red-800">{error} <button type="button" onClick={reload} className="min-h-[44px] font-semibold underline">Try again</button></p>;
  if (data?.status === 'open') return (
    <div>
      <p className="font-semibold text-ink">Request {data.reference}, sent on {formatDate(data.created_at)}</p>
      {data.blocks.length ? <><p className="mt-2 text-sm text-slate-700">We can delete the account when this has ended:</p><ul className="mt-1 list-disc pl-5 text-sm text-slate-700">{data.blocks.map((b) => <li key={b}>{HOLDS[b] ?? b}</li>)}</ul></> : <p className="mt-2 text-sm text-slate-700">Our team is working on it. You are signed out when it is done.</p>}
      <button type="button" disabled={busy} onClick={takeBack} className="btn-secondary mt-4">Take the request back</button>
    </div>
  );
  return (
    <div className="space-y-4">
      {data?.status === 'refused' ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Request {data.reference} was refused: {data.note}</p> : null}
      <label className="block"><span className="field-label">Why do you want to leave? (optional)</span><textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="field-input" /></label>
      <button type="button" disabled={busy} onClick={send} className="inline-flex min-h-[44px] items-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50">Delete my account</button>
      <AskHost />
    </div>
  );
}
