import { useState } from 'react';
import toast from 'react-hot-toast';
import { Badge, Button, Card, Failed, Notice, Skeleton, ask, useLoad } from './ui';
import { getRideCleanup, previewRideCleanup, setRideFeatureFlag } from '../../services/rideBookingService';
import { formatAgo } from '../../utils/rideFormat';

const RULES = [
  ['files', 'Pictures of refused, replaced and ended documents', '90 days'], ['requests', 'Ride requests that are over', '90 days'], ['offers', 'Offers of drivers that nobody took', '90 days'],
  ['drafts', 'Drafts that were never published', '30 days'], ['trip_links', 'Trip links that ended', '30 days'], ['notifications', 'Notifications', '180 days'], ['start_codes', 'Start codes', '1 day'], ['job_logs', 'Technical job logs', '14 days'],
];
const JOBS = {
  'ridemate-expire-outdated-rides-every-15-minutes': 'Close old rides, requests and chat', 'ridemate-document-expiry-daily': 'Check when documents end',
  'ridemate-payment-sync-every-5-minutes': 'Check payments with Razorpay', 'ridemate-reminders-every-15-minutes': 'Send ride reminders', 'ridemate-deliveries-every-minute': 'Send e-mails and browser notices', 'ridemate-payment-reminder-daily': 'Remind passengers of unpaid rides',
  'ridemate-policy-reminder-daily': 'Remind members of the policies', 'ridemate-account-actions-every-15-minutes': 'End timed suspensions', 'ridemate-clean-geo-hourly': 'Empty the map cache', 'ridemate-clean-up-nightly': 'Count or delete old records', 'ridemate-clean-files-nightly': 'Delete old pictures',
};
const total = (c) => Object.values(c ?? {}).reduce((a, n) => a + Number(n), 0);

export default function RideAdminCleanup() {
  const { loading, data, error, reload } = useLoad(getRideCleanup);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Skeleton n={2} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { enabled, runs = [], jobs = [] } = data;
  const counts = preview ?? runs.find((r) => r.dry_run)?.counts;

  async function count() {
    setBusy(true);
    const { data: done, error: failed } = await previewRideCleanup();
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    setPreview(done.counts); reload();
  }
  async function toggle() {
    const note = await ask({ title: enabled ? 'Stop deleting old records?' : 'Delete old records every night?', input: { label: 'Reason (optional)', optional: true }, confirm: enabled ? 'Stop deleting' : 'Delete every night', danger: !enabled,
      text: enabled ? 'From tonight the clean-up only counts.' : 'Records in this list are removed for good after the time shown. Agree the times with your lawyer first.' });
    if (note === null) return;
    const { error: failed } = await setRideFeatureFlag('cleanup_enabled', !enabled, note);
    if (failed) toast.error(failed); else { toast.success('Setting saved'); reload(); }
  }
  return (
    <Card title="Clean-up of old records" action={<Badge tone={enabled ? 'green' : 'amber'}>{enabled ? 'Deletes every night' : 'Only counts'}</Badge>}
      text="Bookings, payments, reports, reviews and the audit log are never deleted here. Files of suspended or reported members stay.">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="py-2 pr-3 font-medium">Record</th><th scope="col" className="py-2 pr-3 font-medium">Kept for</th><th scope="col" className="py-2 text-right font-medium">Due now</th></tr></thead>
        <tbody>{RULES.map(([k, label, kept]) => <tr key={k} className="border-b border-slate-100"><th scope="row" className="py-2.5 pr-3 font-normal text-ink">{label}</th><td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">{kept}</td><td className="py-2.5 text-right font-semibold tabular-nums text-ink">{counts?.[k] ?? '–'}</td></tr>)}</tbody>
      </table>
      <div className="mt-4 flex flex-wrap gap-2"><Button small variant="secondary" disabled={busy} onClick={count}>{busy ? 'Counting…' : 'Count now'}</Button><Button small variant={enabled ? 'secondary' : 'danger'} onClick={toggle}>{enabled ? 'Stop deleting' : 'Delete every night'}</Button></div>
      <Notice className="mt-4">Counting changes nothing. Chat is a separate rule: it goes 90 days after a ride, later if a report or payment is open.</Notice>
      <h3 className="mt-6 text-sm font-semibold text-ink">Scheduled jobs</h3>
      {jobs.length ? <ul className="mt-1 divide-y divide-slate-100 text-sm">{jobs.map((j) => (
        <li key={j.name} className="flex items-center justify-between gap-3 py-2.5"><span><span className="block text-ink">{JOBS[j.name] ?? j.name}</span><span className="text-slate-600">{j.last_at ? `Last run: ${formatAgo(j.last_at)}` : 'Has not run yet'}</span></span>
          {j.failed ? <Badge tone="red">{j.failed} failed in 7 days</Badge> : j.last_at ? <Badge tone="green">Works</Badge> : <Badge>Waiting</Badge>}</li>))}</ul> : <p className="mt-1 text-sm text-slate-600">No scheduled jobs on this server.</p>}
      {runs.length ? <><h3 className="mt-6 text-sm font-semibold text-ink">Last runs</h3><ul className="mt-1 divide-y divide-slate-100 text-sm">{runs.slice(0, 5).map((r) => <li key={r.id} className="flex justify-between gap-3 py-2"><span className="text-slate-600">{formatAgo(r.ran_at)}{r.by_hand ? ', by hand' : ''}</span><span className="text-ink">{r.dry_run ? `${total(r.counts)} due, nothing deleted` : `${total(r.counts)} deleted`}</span></li>)}</ul></> : null}
    </Card>
  );
}
