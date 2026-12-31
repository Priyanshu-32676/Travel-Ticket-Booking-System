import { useCallback, useContext, useState } from 'react';
import { BadgeCheck, Flag, Phone, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import RideReportForm from '../../components/ridemate/RideReportForm';
import { Avatar, Badge, Button, Card, Failed, Field, Notice, PageTitle, Sheet, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { AuthContext } from '../../context/AuthContext';
import { addEmergencyContact, getEmergencyContacts, getMyRideReports, getRideBlocks, removeEmergencyContact, unblockRideMember } from '../../services/rideBookingService';
import { formatDay } from '../../utils/rideFormat';

const MAX_CONTACTS = 3;
const TIPS = [
  'Match the number plate, vehicle and driver with your booking before you get in.', 'Tell your start code only when you are at the vehicle.', 'Wear a helmet on a two-wheeler and a seat belt in a car.',
  'Use Share trip in your booking to tell someone you trust.', 'Do not pay through links sent in chat.',
];
const STATUS = { OPEN: ['Received', 'amber'], IN_REVIEW: ['Being checked', 'blue'], RESOLVED: ['Resolved', 'green'], DISMISSED: ['Closed', 'grey'] };
const load = async () => {
  const [c, r, b] = await Promise.all([getEmergencyContacts(), getMyRideReports(), getRideBlocks()]);
  return { data: { contacts: c.data, reports: r.data, blocks: b.data }, error: c.error || r.error || b.error };
};

export default function RideMateSafetyPage() {
  const userId = useContext(AuthContext)?.user?.id;
  const { loading, data, error, reload } = useLoad(load);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [wrong, setWrong] = useState('');
  const [reporting, setReporting] = useState(false);

  const add = useCallback(async (e) => {
    e.preventDefault();
    const phone = form.phone.replace(/[\s-]/g, '');
    if (form.name.trim().length < 2 || !/^\+?\d{10,15}$/.test(phone)) { setWrong('Enter a name and a phone number with at least 10 digits.'); return; }
    const { error: failed } = await addEmergencyContact(userId, { name: form.name.trim(), phone });
    setWrong(failed || '');
    if (failed) return;
    setForm({ name: '', phone: '' });
    reload();
  }, [form, userId, reload]);
  async function remove(c) {
    if (!await ask({ title: `Remove ${c.name}?`, confirm: 'Remove', danger: true })) return;
    const { error: failed } = await removeEmergencyContact(c.id);
    if (failed) toast.error(failed); else reload();
  }
  async function unblock(b) {
    if (!await ask({ title: `Unblock ${b.name}?`, text: 'You can see each other’s rides again.', confirm: 'Unblock' })) return;
    const { error: failed } = await unblockRideMember(b.user_id);
    if (failed) toast.error(failed); else { toast.success('Unblocked'); reload(); }
  }

  const { contacts = [], reports = [], blocks = [] } = data ?? {};
  return (
    <>
      <PageTitle title="Safety Centre" />
      <section className="on-dark mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-rose-800 p-5 text-white sm:p-6">
        <div className="max-w-xl"><h2 className="font-display text-lg font-semibold">In danger right now?</h2><p className="mt-1 text-sm">Call 112, the national emergency number. YatraSetu does not run an emergency service and cannot send help.</p></div>
        <Button href="tel:112" icon={Phone} className="!bg-white !text-rose-800 max-sm:w-full">Call 112</Button>
      </section>
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Card title="Emergency contacts" text="For you to call quickly. We do not message them on our own. Only you can see them.">
          {loading ? <Skeleton n={1} className="h-16" /> : (
            <ul className="space-y-2">
              {contacts.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 text-sm">
                  <Avatar name={c.name} className="h-10 w-10 text-sm" /><span className="min-w-0 flex-1"><strong className="block truncate text-ink">{c.name}</strong><span className="text-slate-600">{c.phone}</span></span>
                  <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`} className="grid h-11 w-11 place-items-center rounded-full border border-slate-300 bg-white text-ink"><Phone className="h-5 w-5" /></a>
                  <button type="button" aria-label={`Remove ${c.name}`} onClick={() => remove(c)} className="grid h-11 w-11 place-items-center rounded-full text-rose-700 hover:bg-rose-50"><Trash2 className="h-5 w-5" /></button>
                </li>
              ))}
            </ul>
          )}
          {!loading && contacts.length < MAX_CONTACTS ? (
            <form noValidate onSubmit={add} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Name"><input value={form.name} maxLength={80} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} className="rm-input" /></Field>
              <Field label="Phone"><input type="tel" value={form.phone} maxLength={18} autoComplete="off" onChange={(e) => setForm({ ...form, phone: e.target.value })} className="rm-input" /></Field>
              {wrong ? <Notice tone="red" role="alert" className="sm:col-span-2">{wrong}</Notice> : null}
              <Button type="submit" variant="secondary" className="sm:col-span-2">Add contact</Button>
            </form>
          ) : loading ? null : <p className="mt-3 text-sm text-slate-600">You can save up to {MAX_CONTACTS} contacts.</p>}
        </Card>
        <Card title="Before every ride"><ul className="space-y-3 text-sm text-slate-700">{TIPS.map((t) => <li key={t} className="flex gap-2.5"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{t}</li>)}</ul></Card>
        <Card title="Report a problem" text="To report a person from a ride, open that booking. Then we know who it is about." action={<Button small variant="secondary" icon={Flag} onClick={() => setReporting(true)}>Report</Button>}>
          {reports.length ? (
            <ul aria-label="My reports" className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
              {reports.map((r) => <li key={r.report_reference} className="flex items-center justify-between gap-3 py-3"><span><span className="block font-semibold text-ink">{r.report_reference}</span><span className="text-slate-600">{formatDay(r.created_at)}</span></span><Badge tone={STATUS[r.status]?.[1]}>{STATUS[r.status]?.[0]}</Badge></li>)}
            </ul>
          ) : <p className="text-sm text-slate-600">You have not reported anything.</p>}
        </Card>
        <Card title="Blocked people" text="You and a blocked person never see each other’s rides.">
          {blocks.length ? <ul className="divide-y divide-slate-100 text-sm">{blocks.map((b) => <li key={b.user_id} className="flex items-center gap-3 py-3"><Avatar name={b.name} className="h-10 w-10 text-sm" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{b.name}</span><span className="text-slate-600">Since {formatDay(b.blocked_at)}</span></span><Button small variant="secondary" onClick={() => unblock(b)}>Unblock</Button></li>)}</ul>
            : <p className="text-sm text-slate-600">You have not blocked anyone. You can block a person from a booking or a chat.</p>}
        </Card>
      </div>
      <Sheet open={reporting} title="Report a problem" onClose={() => setReporting(false)}><RideReportForm onDone={reload} /></Sheet>
    </>
  );
}
