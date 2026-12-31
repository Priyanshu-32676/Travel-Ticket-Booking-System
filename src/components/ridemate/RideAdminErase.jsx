import { useState } from 'react';
import toast from 'react-hot-toast';
import { eraseRideMember } from '../../services/rideMemberService';
import { formatDay } from '../../utils/rideFormat';
import { Button, Notice, ask } from './ui';

const BLOCKS = { staff: 'This person is an administrator', decision: 'A suspension or restriction is active', ride: 'A ride or a request is open', payment: 'A payment, payout or refund is open', case: 'A complaint, a fraud claim or a number-plate check is open' };

// On request of the member only. The server decides what can go; this shows it before anything happens.
export default function RideAdminErase({ userId, name, onDone }) {
  const [blocks, setBlocks] = useState(null);
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    const { data: plan, error } = await eraseRideMember(userId);
    setBusy(false);
    if (error) { toast.error(error); return; }
    setBlocks(plan.blocks);
    if (plan.blocks.length) return;
    const kept = plan.name_kept_until ? `Name, phone number and number plate stay until ${formatDay(`${plan.name_kept_until}T12:00:00+05:30`)}, one year after the last ride. Run this again then.` : 'Name, phone number and number plate go as well.';
    const reason = await ask({ title: `Delete the personal data of ${name}?`, danger: true, confirm: 'Delete for good', input: { label: 'Reason', hint: 'For example the number of the request.', min: 5 },
      text: `The membership ends. Papers (${plan.files} pictures), UPI ID, contacts, saved places and notices are deleted. ${kept} Bookings, payments, complaints and the audit log stay. This cannot be undone.` });
    if (!reason) return;
    setBusy(true);
    const { data: done, error: failed } = await eraseRideMember(userId, reason, true);
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    if (!done.done) { setBlocks(done.blocks); return; }
    toast.success('Deleted. The pictures go in the next night.');
    onDone();
  }
  return (
    <section>
      <h3 className="font-semibold text-ink">Personal data</h3>
      <p className="mt-1 text-sm text-slate-600">Only when the member has asked for it, and only by a Super Admin.</p>
      <Button small variant="secondary" className="mt-2 !text-rose-700" busy={busy} onClick={start}>Delete personal data</Button>
      {blocks?.length ? <Notice tone="amber" className="mt-3" title="Not possible yet"><ul className="list-disc pl-4">{blocks.map((b) => <li key={b}>{BLOCKS[b] ?? b}</li>)}</ul></Notice> : null}
    </section>
  );
}
