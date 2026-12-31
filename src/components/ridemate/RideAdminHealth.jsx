import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { checkRideFunctions, getRideHealth, recordRideBackup } from '../../services/rideBookingService';
import { rupees } from '../../services/ridePaymentService';
import { ago, formatAgo, formatDay, istDate } from '../../utils/rideFormat';
import { JOBS } from '../../utils/rideJobs';
import { Badge, Button, Card, Failed, Notice, Skeleton, ask, useLoad } from './ui';

const FUNCTIONS = {
  ridemate_geo: 'Address search and routes', ridemate_payment: 'Pay now', sync_ridemate_payments: 'Check payments with Razorpay', ridemate_payment_webhook: 'Messages from Razorpay', ridemate_phone_code: 'Codes by SMS', upload_ridemate_document: 'Upload of documents',
  get_ridemate_doc_signed_url: 'Opening of documents', ridemate_evidence: 'Files of complaints', ridemate_private: 'UPI IDs of drivers', clean_ridemate_docs: 'Clean-up of files', send_ridemate_notices: 'E-mails and browser notices', process_email_outbox: 'Ticket e-mails',
};
const ERRORS = { NO_RECIPIENT_EMAIL: 'The member has no e-mail address', EMAIL_NOT_CONFIGURED: 'No e-mail provider is connected', NO_ANSWER: 'No answer from the sender', TIMEOUT: 'The provider did not answer in time', NETWORK_ERROR: 'No connection to the provider', ACCOUNT_LOOKUP_FAILED: 'The account service did not answer', HTTP_401: 'The provider refused the key', HTTP_429: 'The provider refused: too many at once' };
const communication = ['?section=communication', 'Open Communication'], payments = ['?section=payments', 'Open Payments'], maps = ['?section=maps', 'Open Geoapify usage'], signIn = ['/admin/security', 'Open Sign-in security'], members = ['?section=members', 'Open Members'];
// What happened, and what to do about it. The full steps are in docs/ridemate/RECOVERY.md.
export const PROBLEMS = {
  function_down: ['A server function does not answer', 'Press "Check functions" again in a minute. If it stays, look at status.supabase.com, then deploy the function again (recovery guide, part 4).'],
  job_failed: ['A scheduled job failed the last time', 'The next run tries again by itself. If it fails twice, send the message below to your developer.'],
  job_late: ['A scheduled job has stopped running', 'Look at status.supabase.com. If the project was paused, open it in Supabase and choose Restore. Otherwise your developer has to look at the job.'],
  job_off: ['A scheduled job is switched off', 'Someone switched it off in Supabase. Switch it on again under Integrations, Cron.'],
  calls_failing: ['Many calls to the server functions fail', 'Single failures are normal, because every job tries again. Look at status.supabase.com, and at the function logs in Supabase.'],
  refund_waiting: ['Refunds have been waiting for more than 3 days', 'Make the refund in the Razorpay Dashboard. RideMate finds it by itself within 5 minutes.', payments],
  email_waiting: ['E-mails have been waiting for more than an hour', 'Check in Brevo that the account is active, the sender is verified and credits are left.', communication],
  connections: ['The database connections are filling up', 'Wait some minutes. If it happens often, a larger Supabase plan is needed (see the load document). Nothing is bought by itself.'],
  geo_paused: ['Geoapify asked us to slow down', 'Address search comes back by itself. Saved places and the cache still work.', maps],
  geo_quota: ['Many of the map credits of today are used', 'At the limit address search stops until 5:30 am IST. There is no bill.', maps],
  email_quota: ['Many of the e-mails of today are used', 'Brevo stops at 300 a day. Optional ride e-mails already leave room for ticket e-mails.', communication],
  email_failed: ['Some e-mails could not be sent', 'Open the history to see why, and send them again.', communication],
  payout_waiting: ['Drivers have been waiting for their money for more than 2 days', 'Pay them from your bank or UPI app and enter the UTR.', payments],
  payment_hold: ['Payments are on hold', 'Decide whether the driver is paid or the passenger gets the money back.', payments],
  database_size: ['The database is getting full', 'At 500 MB a free Supabase project can only be read. Switch on the clean-up of old records, or choose a larger plan.', ['?section=settings', 'Open Settings']],
  live_quota: ['Many live pages are open at once', 'The free Supabase plan carries 200. Above that, chat and notices arrive only when a page is opened again.'],
  recovery_used: ['An administrator signed in with a recovery code', 'Ask your administrators whether it was one of them. If not, follow the incident guide, "An administrator account was taken over".', signIn],
  bad_codes: ['Wrong recovery codes were entered for an administrator', 'Somebody knows the password of an administrator, or an administrator lost the paper. Ask them today, and change the password.', signIn],
  bad_signatures: ['Payment messages with a wrong signature were refused', 'No payment was changed. One or two can be a test. If there are many, compare the webhook secret in Razorpay and in Supabase, then follow the incident guide.', payments],
  staff_refused: ['Many attempts to use administrator functions were refused', 'Nothing was opened. Look in Supabase under Logs, Edge Functions, who it was, and suspend the account if needed.', members],
  staff_curious: ['An administrator opened unusually many private records', 'Ask why. Every opening is written in the audit log of the member. If there is no good reason, take the rights away.', ['?section=audit', 'Open the audit log']],
  at_limit: ['Accounts have reached their limit for one day', 'They can go on tomorrow. If it is a real member, talk to them. If it is spam, open the member and decide.', members],
  notice_flood: ['A member received unusually many notices today', 'Look which event repeats itself in the history.', communication],
  staff_no_app: ['Administrators sign in with a password only', 'Each one should set up an authenticator app and keep the recovery codes on paper.', signIn],
  backup_old: ['There is no back-up of the last 8 days', 'Supabase Free makes none. Make one with the tool of the project (recovery guide, part 1), then write it down below.'],
  storage_size: ['The file storage is getting full', 'A free Supabase project holds 1 GB. Switch on the clean-up of old records, or choose a larger plan.', ['?section=settings', 'Open Settings']],
};
const mb = (bytes) => `${Math.round(Number(bytes) / 1048576).toLocaleString('en-IN')} MB`;
const count = (n) => Number(n ?? 0).toLocaleString('en-IN');
const named = (key, detail) => (key.startsWith('job') ? JOBS[detail] : key === 'function_down' ? FUNCTIONS[detail] : null) ?? detail;
const functionState = (f) => (f.silent || f.status === 404 || f.status >= 500 ? ['red', f.silent ? 'No answer' : `Broken (${f.status})`] : f.status ? ['green', 'Answers'] : ['grey', f.waiting ? 'Asking…' : 'Not checked yet']);

function Meter({ label, used, limit, unit = '', note }) {
  const share = limit ? Math.min(100, Math.round((100 * used) / limit)) : 0;
  const tone = share >= 95 ? 'bg-rose-600' : share >= 70 ? 'bg-amber-500' : 'bg-emerald-600';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold text-ink">{label}</span><span className="tabular-nums text-slate-700">{count(used)} of {count(limit)}{unit}</span></div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full ${tone}`} style={{ width: `${share}%` }} /></div>
      {note ? <p className="mt-1 text-sm text-slate-600">{note}</p> : null}
    </div>
  );
}
const Facts = ({ rows }) => <dl className="divide-y divide-slate-100 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-slate-600">{k}</dt><dd className="text-right font-semibold tabular-nums text-ink">{v}</dd></div>)}</dl>;

export default function RideAdminHealth() {
  const { loading, data, error, reload } = useLoad(getRideHealth);
  const [busy, setBusy] = useState(false);
  const later = useRef([]);
  useEffect(() => { // fresh numbers while someone is looking
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 60000);
    const waiting = later.current;
    return () => { clearInterval(t); waiting.forEach(clearTimeout); };
  }, [reload]);
  async function check() {
    setBusy(true);
    const { data: done, error: failed } = await checkRideFunctions();
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    if (!done.asked) toast('They were checked less than a minute ago.');
    reload();
    later.current.push(setTimeout(reload, 4000), setTimeout(reload, 15000));
  }
  async function backup() {
    const day = await ask({ title: 'Write down a back-up', text: 'Only after the tool has said "Done".', input: { label: 'Made on', type: 'date', value: istDate(), min: 10 }, confirm: 'Next' });
    if (!day) return;
    const print = await ask({ title: 'Its fingerprint', input: { label: 'Fingerprint', hint: 'The 64 characters that the tool shows at the end.', min: 64, max: 64 }, confirm: 'Next' });
    if (!print) return;
    const restored = Boolean(await ask({ title: 'Was it loaded into a test project?', text: 'Say yes only if you really did it with this file.', confirm: 'Yes, tested', cancel: 'No' }));
    const { error: failed } = await recordRideBackup(day, print, restored);
    if (failed) toast.error(failed); else { toast.success('Written down'); reload(); }
  }
  if (loading) return <Skeleton n={3} />;
  if (!data) return (
    <>
      <Failed message={error} onRetry={reload} />
      <p className="mt-3 text-sm text-slate-600">If this page stays empty, the database itself may be away. Look at <a className="rm-link" href="https://status.supabase.com" target="_blank" rel="noreferrer">status.supabase.com</a>, and check in Supabase whether the project is paused.</p>
    </>
  );
  const { problems, jobs, functions, calls, database: db, storage, geo, email, notices, payments: pay, security: sec, alerts } = data;
  const groups = Object.entries(problems.reduce((all, p) => ({ ...all, [p.key]: [...(all[p.key] ?? []), p] }), {}));
  const red = problems.some((p) => p.level === 'red');
  const failing = jobs.filter((j) => j.failed);
  const asked = functions.map((f) => f.asked_at).sort()[0];
  return (
    <div className="space-y-5">
      <Card title={groups.length ? (red ? 'Something needs you now' : 'Works, with something to look at') : 'Everything works'} action={<Button small variant="secondary" icon={RefreshCw} onClick={reload}>Refresh</Button>}
        text={`Measured by the server ${ago(data.at)}. This page is not an outside watch: when Supabase itself is down, it cannot tell you.`}>
        {error ? <Notice tone="amber" className="mb-3" role="status">The last refresh did not work. These numbers are from {ago(data.at)}.</Notice> : null}
        {groups.length ? (
          <ul className="space-y-3">{groups.map(([key, list]) => {
            const [title, todo, to] = PROBLEMS[key] ?? [key, 'Send this to your developer.'];
            const details = list.map((p) => named(key, p.detail)).filter(Boolean).join(', ');
            return (
              <li key={key} className={`rounded-xl p-4 text-sm ring-1 ring-inset ${list[0].level === 'red' ? 'bg-rose-50 text-rose-950 ring-rose-200' : 'bg-amber-50 text-amber-950 ring-amber-200'}`}>
                <p className="font-semibold">{list[0].level === 'red' ? 'Now: ' : 'Soon: '}{title}{details ? ` (${details})` : ''}</p>
                <p className="mt-1">{todo}</p>
                {to ? <Link to={to[0]} className="mt-1 inline-flex min-h-[36px] items-center font-semibold underline underline-offset-4">{to[1]}</Link> : null}
              </li>
            );
          })}</ul>
        ) : <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />No problem found in {jobs.length} jobs, {functions.length} functions, e-mails, maps and payments.</p>}
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <Card title="Limits" text="Of the free plans in use today.">
          <div className="space-y-4">
            <Meter label="Database size" used={Math.round(db.bytes / 1048576)} limit={500} unit=" MB" />
            <Meter label="Database connections" used={db.connections} limit={db.connections_max} />
            {storage ? <Meter label="Files" used={Math.round(storage.bytes / 1048576)} limit={1000} unit=" MB" note={`${count(storage.files)} files`} /> : null}
            <Meter label="E-mails in 24 hours" used={email.tickets_sent + email.rides_sent} limit={email.limit} note={`${count(email.tickets_sent)} for tickets, ${count(email.rides_sent)} for RideMate`} />
            <Meter label="Map credits today" used={Number(geo.credits)} limit={geo.limit} note="Starts again at 5:30 am IST" />
            {data.live_members != null ? <Meter label="Members with a live page open" used={data.live_members} limit={200} /> : null}
          </div>
        </Card>
        <Card title="Payments" action={<Badge tone={pay.enabled ? (pay.mode === 'live' ? 'green' : 'blue') : 'grey'}>{pay.enabled ? (pay.mode === 'live' ? 'Live' : 'Sandbox') : 'Off'}</Badge>}>
          <Facts rows={[
            ['Started, not paid yet', pay.open ? `${count(pay.open)}, oldest ${ago(pay.oldest_open)}` : 'None'],
            ['To pay to drivers', pay.payout_due ? `${count(pay.payout_due)} (${rupees(pay.payout_due_paise)}), oldest ${ago(pay.oldest_payout)}` : 'None'],
            ['Refunds to make', pay.refund_due ? `${count(pay.refund_due)}, oldest ${ago(pay.oldest_refund)}` : 'None'],
            ['On hold', count(pay.on_hold)],
            ['Last check with Razorpay', (() => { const j = jobs.find((x) => x.name.includes('payment-sync')); return j?.last_at ? formatAgo(j.last_at) : 'Not yet'; })()],
          ]} />
        </Card>
        <Card title="Server functions" action={<Button small variant="secondary" busy={busy} onClick={check}>Check functions</Button>} text={asked ? `Checked ${ago(asked)}, and by themselves twice an hour.` : 'Checked by themselves twice an hour.'}>
          {functions.length ? <ul className="divide-y divide-slate-100 text-sm">{functions.map((f) => { const [tone, label] = functionState(f); return <li key={f.name} className="flex items-center justify-between gap-3 py-2.5"><span className="text-ink">{FUNCTIONS[f.name] ?? f.name}</span><Badge tone={tone}>{label}</Badge></li>; })}</ul>
            : <p className="text-sm text-slate-600">Not checked yet.</p>}
          {calls?.since ? <p className="mt-3 text-sm text-slate-600">Calls by the scheduled jobs since {ago(calls.since)}: {count(calls.ok)} worked, {count(calls.failed)} failed, {count(calls.silent)} without an answer in time. A job that got no answer asks again at its next run.</p> : null}
        </Card>
        <Card title="Scheduled jobs" text="The last 24 hours.">
          {jobs.length ? <ul className="divide-y divide-slate-100 text-sm">{jobs.map((j) => (
            <li key={j.name} className="flex items-center justify-between gap-3 py-2.5"><span><span className="block text-ink">{JOBS[j.name] ?? j.name}</span><span className="text-slate-600">{j.last_at ? `Last run ${ago(j.last_at)}, ${count(j.runs)} run${j.runs === 1 ? '' : 's'}` : 'Has not run yet'}</span></span>
              <Badge tone={!j.active ? 'grey' : j.late || j.last_status === 'failed' ? 'red' : j.failed ? 'amber' : j.last_at ? 'green' : 'grey'}>{!j.active ? 'Off' : j.late ? 'Stopped' : j.last_status === 'failed' ? 'Failed' : j.failed ? `${j.failed} failed` : j.last_at ? 'Works' : 'Waiting'}</Badge></li>))}</ul> : <p className="text-sm text-slate-600">No scheduled jobs on this server.</p>}
        </Card>
        <Card title="Security" text="The last 24 hours. No names are shown here." action={<Button small variant="secondary" to="/admin/security">Sign-in security</Button>}>
          <Facts rows={[
            ['Administrators with an authenticator app', `${count(sec.staff - sec.staff_without_app)} of ${count(sec.staff)}`], ['Open sign-ins of administrators', count(sec.staff_sessions)], ['Wrong recovery codes', count(sec.bad_codes)],
            ['Administrator functions refused', count(sec.staff_refused)], ['Payment messages with a wrong signature', count(sec.bad_signatures)], ['Settings changed', count(sec.settings_changed)], ['Documents opened by reviewers', count(sec.documents_opened)], ['Accounts at their daily limit', count(sec.at_limit)],
          ]} />
          <p className="mt-3 text-sm text-slate-600">Wrong passwords are counted by Supabase and not here. See them in Supabase under Logs, Auth.</p>
        </Card>
        <Card title="Recent errors" text="Jobs of the last 24 hours, messages of the last 7 days.">
          {failing.length || notices.failures.length ? <ul className="divide-y divide-slate-100 text-sm">
            {failing.map((j) => <li key={j.name} className="py-2.5"><span className="block font-semibold text-ink">{JOBS[j.name] ?? j.name}, {j.failed} time{j.failed === 1 ? '' : 's'}</span><span className="break-words text-slate-600">{j.message}</span></li>)}
            {notices.failures.map((f) => <li key={f.channel + f.error} className="py-2.5"><span className="block font-semibold text-ink">{f.channel === 'email' ? 'E-mail' : 'Browser notice'}, {count(f.n)} time{f.n === 1 ? '' : 's'}</span><span className="text-slate-600">{ERRORS[f.error] ?? f.error}, last {ago(f.last_at)}</span></li>)}
          </ul> : <p className="text-sm text-slate-600">None.</p>}
        </Card>
        <Card title="Alerts sent" text="Red problems go to every Super Admin by notice and e-mail, each at most once a day. Limits from 85%, full storage and missing back-ups are told as well.">
          {alerts.length ? <ul className="divide-y divide-slate-100 text-sm">{alerts.map((a) => <li key={a.created_at + a.body} className="py-2.5"><span className="block text-ink">{a.body.replace(/ Open System health.*$/, '')}</span><span className="text-slate-600">{formatAgo(a.created_at)}</span></li>)}</ul> : <p className="text-sm text-slate-600">None in the last 14 days.</p>}
          <Facts rows={[['Database running since', formatAgo(db.up_since)], ['PostgreSQL', db.version], ['Browsers with notices on', count(notices.devices)], ['Size of the database', mb(db.bytes)]]} />
        </Card>
      </div>
      <Notice title="Back-ups" tone={sec.backup ? undefined : 'amber'} action={data.super ? <Button small variant="secondary" onClick={backup}>Write down a back-up</Button> : null}>
        {sec.backup ? `Last one: ${formatDay(`${sec.backup.made_on}T12:00:00+05:30`)}. ${sec.backup.tested_on ? `Last one that was loaded into a test project: ${formatDay(`${sec.backup.tested_on}T12:00:00+05:30`)}.` : 'None was loaded into a test project yet.'} ` : 'None was written down yet. '}The free Supabase plan makes no back-ups by itself. The steps are in the recovery guide of the project (docs/ridemate/RECOVERY.md).
      </Notice>
    </div>
  );
}
