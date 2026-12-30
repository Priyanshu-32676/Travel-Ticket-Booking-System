import { useCallback, useContext, useEffect, useState } from 'react';
import { Phone, Trash2 } from 'lucide-react';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideReportForm from '../../components/ridemate/RideReportForm';
import { AuthContext } from '../../context/AuthContext';
import { addEmergencyContact, getEmergencyContacts, getMyRideReports, removeEmergencyContact } from '../../services/rideBookingService';
import { formatRideTime } from '../../utils/rideFormat';

const MAX_CONTACTS = 3;
const TIPS = [
  'Match the number plate, vehicle and driver with your booking before you get in.',
  'Tell your start code only when you are at the vehicle.',
  'Wear a helmet on a two-wheeler and a seat belt in a car.',
  'Share your trip with someone you trust.',
  'Do not pay through links sent in chat.',
];
const STATUS = { OPEN: 'Received', IN_REVIEW: 'Being checked', RESOLVED: 'Resolved', DISMISSED: 'Closed' };

export default function RideMateSafetyPage() {
  const userId = useContext(AuthContext)?.user?.id;
  const [contacts, setContacts] = useState([]);
  const [reports, setReports] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [c, r] = await Promise.all([getEmergencyContacts(), getMyRideReports()]);
    setContacts(c.data);
    setReports(r.data);
    setError(c.error || r.error || '');
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    const phone = form.phone.replace(/[\s-]/g, '');
    if (form.name.trim().length < 2 || !/^\+?\d{10,15}$/.test(phone)) { setError('Enter a name and a phone number with at least 10 digits.'); return; }
    const { error: err } = await addEmergencyContact(userId, { name: form.name.trim(), phone });
    if (err) { setError(err); return; }
    setForm({ name: '', phone: '' });
    load();
  }

  return (
    <RideMateLayout>
      <h1 className="section-heading">Safety Centre</h1>
      <section className="mt-5 rounded-3xl bg-rose-800 p-6 text-white">
        <h2 className="text-lg font-bold">In danger right now?</h2>
        <p className="mt-1 text-sm">Call 112, the national emergency number. YatraSetu does not run an emergency service and cannot send help.</p>
        <a href="tel:112" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-rose-800"><Phone className="h-5 w-5" /> Call 112</a>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card-surface p-5">
          <h2 className="text-base font-bold text-ink">Emergency contacts</h2>
          <p className="mt-1 text-sm text-slate-600">Saved for you to call quickly. We do not message them on our own. Only you can see them.</p>
          <ul className="mt-3 space-y-2">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                <span><strong className="text-ink">{c.name}</strong><br />{c.phone}</span>
                <span className="flex gap-2">
                  <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`} className="rounded-lg border border-slate-300 p-2.5 text-ink"><Phone className="h-4 w-4" /></a>
                  <button type="button" aria-label={`Remove ${c.name}`} onClick={() => removeEmergencyContact(c.id).then(load)} className="rounded-lg border border-slate-300 p-2.5 text-rose-700"><Trash2 className="h-4 w-4" /></button>
                </span>
              </li>
            ))}
          </ul>
          {contacts.length < MAX_CONTACTS ? (
            <form onSubmit={add} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-ink">Name<input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} className="field-input mt-1" /></label>
              <label className="text-sm font-semibold text-ink">Phone<input type="tel" value={form.phone} maxLength={18} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="field-input mt-1" /></label>
              <button type="submit" className="btn-primary justify-center sm:col-span-2">Add contact</button>
            </form>
          ) : <p className="mt-3 text-sm text-slate-600">You can save up to {MAX_CONTACTS} contacts.</p>}
          {error ? <p role="alert" className="field-error mt-2">{error}</p> : null}
        </section>

        <section className="card-surface p-5">
          <h2 className="text-base font-bold text-ink">Before every ride</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-700">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>

        <section className="card-surface p-5">
          <h2 className="mb-3 text-base font-bold text-ink">Report a problem</h2>
          <p className="mb-3 text-sm text-slate-600">To report a person from a ride, open that booking in My Rides so we know who it is about.</p>
          <RideReportForm onDone={load} />
        </section>

        {reports.length ? (
          <section className="card-surface p-5">
            <h2 className="text-base font-bold text-ink">My reports</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {reports.map((r) => <li key={r.report_reference} className="flex justify-between gap-3 border-b border-slate-100 pb-2"><span className="font-mono">{r.report_reference}</span><span>{STATUS[r.status]}</span><span className="text-slate-600">{formatRideTime(r.created_at)}</span></li>)}
            </ul>
          </section>
        ) : null}
      </div>
    </RideMateLayout>
  );
}
