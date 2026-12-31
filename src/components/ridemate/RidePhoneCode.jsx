import { useState } from 'react';
import toast from 'react-hot-toast';
import { confirmPhoneCode, getNoticeSettings, sendPhoneCode } from '../../services/rideNoticeService';
import { Button, Field, useLoad } from './ui';

// Shows nothing until a Super Admin has connected an SMS provider. Then the member can confirm the number instead of waiting for a call.
export default function RidePhoneCode({ onDone }) {
  const { data } = useLoad(getNoticeSettings);
  const [end, setEnd] = useState(''); // last digits of the number, once a code is on its way
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data?.sms_on) return null;
  async function send() {
    setBusy(true);
    const { data: sent, error } = await sendPhoneCode();
    setBusy(false);
    if (error) toast.error(error); else { setEnd(sent.ends_with); setCode(''); }
  }
  async function check(e) {
    e.preventDefault();
    setBusy(true);
    const { data: result, error } = await confirmPhoneCode(code);
    setBusy(false);
    if (error) { toast.error(error); return; }
    if (result.confirmed) { toast.success('Your number is confirmed'); onDone(); return; }
    setCode('');
    if (result.ended) setEnd('');
    toast.error(result.ended ? 'This code has ended. Ask for a new one.' : 'This code is not right.');
  }
  return end ? (
    <form onSubmit={check} className="flex flex-wrap items-end gap-3 py-3">
      <Field label={`Code sent to the number ending in ${end}`} className="min-w-[12rem] flex-1"><input required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="rm-input" /></Field>
      <Button type="submit" busy={busy}>Confirm</Button>
      <Button variant="quiet" small disabled={busy} onClick={send}>Send again</Button>
    </form>
  ) : <p className="py-3 text-sm text-slate-700">Confirm it yourself: <Button small variant="secondary" busy={busy} onClick={send}>Send a code by SMS</Button></p>;
}
