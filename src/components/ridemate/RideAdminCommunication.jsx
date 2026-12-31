import { useCallback, useState } from 'react';
import { Mail, Megaphone, Smartphone } from 'lucide-react';
import toast from 'react-hot-toast';
import { getCommunication, getDeliveries, getSmsState, getUnpaidRides, retryDelivery, sendAnnouncement, sendTestNotice, setCommunication, withdrawAnnouncement } from '../../services/rideNoticeService';
import { rupees } from '../../services/ridePaymentService';
import { formatAgo, formatRideTime } from '../../utils/rideFormat';
import { Switch } from './RideNoticeSettings';
import { Badge, Button, Card, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';

const REMINDERS = { ride_soon: 'leaving soon', ride_tomorrow: 'coming up', response_waiting: 'drivers to answer', request_ending: 'requests ending', verification: 'verification', reviewers: 'reviewers', unread: 'unread notices', paused: 'paused for maintenance' };
const JOBS = {
  'ridemate-reminders-every-15-minutes': 'Ride, answer and verification reminders', 'ridemate-deliveries-every-minute': 'Send e-mails and browser notices', 'ridemate-payment-reminder-daily': 'Unpaid rides: day 1, 3 and 7',
  'ridemate-document-expiry-daily': 'Documents that end', 'ridemate-policy-reminder-daily': 'Policy reminder, once a quarter', 'ridemate-expire-outdated-rides-every-15-minutes': 'Close old requests and rides',
};
const WHY = {
  EMAIL_NOT_CONFIGURED: 'No e-mail provider is connected', NO_RECIPIENT_EMAIL: 'The member has no e-mail address', DAILY_LIMIT: 'Daily limit for optional e-mails, so that ticket e-mails keep their room', ALREADY_READ: 'Already read on the website',
  TOO_LATE: 'Too late to be useful', DEVICE_GONE: 'The browser has ended its subscription', NO_ANSWER: 'No answer from the sender', TIMEOUT: 'The provider did not answer in time', NETWORK_ERROR: 'No connection to the provider',
};
const STATE = {
  delivered: ['green', 'In the mailbox'], bounced: ['red', 'Bounced'], blocked: ['red', 'Blocked by provider'], sent: ['blue', 'Handed over'], pending: ['amber', 'Waiting'], processing: ['amber', 'Being sent'], failed: ['red', 'Failed'], skipped: ['grey', 'Not needed'],
};
const COUNTED = [['email', Mail, 'E-mail', ['delivered', 'sent', 'bounced', 'blocked', 'failed', 'skipped', 'pending']], ['push', Smartphone, 'Browser notices', ['sent', 'failed', 'skipped', 'pending']]];

function Deliveries() {
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const { loading, data, error, reload } = useLoad(useCallback(() => getDeliveries(channel, status), [channel, status]));
  async function again(id) {
    const { error: failed } = await retryDelivery(id);
    if (failed) toast.error(failed); else { toast.success('Will be sent again'); reload(); }
  }
  const pick = (label, value, set, options) => <Field label={label} className="min-w-[9rem]"><select value={value} onChange={(e) => set(e.target.value)} className="rm-input">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>;
  return (
    <Card title="Delivery history" text="The latest 30 messages of your choice. A message names the member, never the address or the text.">
      <div className="mb-3 flex flex-wrap gap-3">{pick('Way', channel, setChannel, [['', 'All'], ['email', 'E-mail'], ['push', 'Browser']])}{pick('Result', status, setStatus, [['', 'All'], ['failed', 'Failed'], ['sent', 'Sent'], ['pending', 'Waiting'], ['skipped', 'Not needed']])}</div>
      {loading ? <Skeleton n={2} className="h-14" /> : error ? <Failed message={error} onRetry={reload} /> : data.length ? (
        <ul className="divide-y divide-slate-100 text-sm">{data.map((d) => {
          const [tone, label] = STATE[d.outcome ?? d.status] ?? ['grey', d.status];
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="min-w-0"><span className="block font-semibold text-ink">{d.title}</span><span className="text-slate-600">{d.member ?? 'Team'}, {d.channel === 'email' ? 'e-mail' : 'browser'}, {formatAgo(d.created_at)}{d.error ? `. ${WHY[d.error] ?? d.error}` : ''}</span></span>
              <span className="flex items-center gap-2"><Badge tone={tone}>{label}</Badge>{d.status === 'failed' ? <Button small variant="secondary" onClick={() => again(d.id)}>Send again</Button> : null}</span>
            </li>
          );
        })}</ul>
      ) : <p className="text-sm text-slate-600">No message of this kind yet.</p>}
    </Card>
  );
}

function Unpaid({ onMember }) {
  const { loading, data, error, reload } = useLoad(getUnpaidRides);
  return (
    <Card title="Completed, but not paid" text="Bookings that are being questioned are not in this list.">
      {loading ? <Skeleton n={1} className="h-14" /> : error ? <Failed message={error} onRetry={reload} /> : data.length ? (
        <ul className="divide-y divide-slate-100 text-sm">{data.map((u) => (
          <li key={u.booking_reference} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span><span className="block font-semibold text-ink">{u.passenger}, {rupees(u.total_paise)}{u.test ? ' (Sandbox)' : ''}</span><span className="text-slate-600">{u.booking_reference}, completed {formatAgo(u.completed_at)}. {u.reminders} of 3 reminders sent{u.member_unpaid > 1 ? `. ${u.member_unpaid} unpaid rides in total` : ''}</span></span>
            <Button small variant="secondary" onClick={() => onMember(u.user_id)}>Open member</Button>
          </li>))}</ul>
      ) : <p className="text-sm text-slate-600">Every completed ride is paid.</p>}
    </Card>
  );
}

function AnnouncementForm({ onDone }) {
  const [form, setForm] = useState({ kind: 'service', audience: 'everyone', title: '', body: '', link: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await sendAnnouncement(form);
    setBusy(false);
    if (error) toast.error(error); else { toast.success(`Sent to ${data.recipients} member${data.recipients === 1 ? '' : 's'}`); onDone(); }
  }
  return (
    <form onSubmit={send} className="space-y-4">
      <Field label="Kind"><select value={form.kind} onChange={set('kind')} className="rm-input"><option value="service">About the service, for everyone</option><option value="promotion">Promotion, only for members who asked for them</option></select></Field>
      <Field label="For"><select value={form.audience} onChange={set('audience')} className="rm-input"><option value="everyone">All members</option><option value="drivers">Members with a vehicle</option></select></Field>
      <Field label="Title"><input required minLength={3} maxLength={80} value={form.title} onChange={set('title')} className="rm-input" /></Field>
      <Field label="Text"><textarea required minLength={5} maxLength={400} rows={4} value={form.body} onChange={set('body')} className="rm-input" /></Field>
      <Field label="Page on this website (optional)" hint="For example /ridemate/policies"><input pattern="/[A-Za-z0-9/_?=&#\-]*" value={form.link} onChange={set('link')} className="rm-input" /></Field>
      <Notice>It appears in the notice list, and on devices that are switched on. It is not sent by e-mail.</Notice>
      <Button type="submit" busy={busy} className="w-full">Send now</Button>
    </form>
  );
}

export default function RideAdminCommunication({ onMember }) {
  const { loading, data, error, reload } = useLoad(getCommunication);
  const [writing, setWriting] = useState(false);
  const [rule, setRule] = useState(null);
  const [version, setVersion] = useState(0);
  if (loading) return <Skeleton n={3} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { counts, members, jobs, runs, unpaid, announcements } = data;
  const save = async (change, done = 'Setting saved') => { const { error: failed } = await setCommunication(change); if (failed) toast.error(failed); else { toast.success(done); reload(); } };

  async function test() {
    const { data: sent, error: failed } = await sendTestNotice();
    if (failed) { toast.error(failed); return; }
    toast.success(`On its way: ${sent.email ? '1 e-mail' : 'no e-mail'}, ${sent.devices} device${sent.devices === 1 ? '' : 's'}. The result is in the history.`);
    setTimeout(() => setVersion((v) => v + 1), 4000);
  }
  async function toggle(key, label) {
    const on = !data[key];
    if (key === 'sms' && on) {
      const { data: sms, error: failed } = await getSmsState();
      if (failed || !sms.ready) { toast.error(failed || `First save these secrets in Supabase: ${sms.missing.join(', ')}`); return; }
    }
    if (await ask({ title: `${on ? 'Turn on' : 'Turn off'} ${label}?`, text: 'This changes the live website for everyone.', confirm: on ? 'Turn on' : 'Turn off' })) save({ [key]: on });
  }
  async function withdraw(a) {
    if (!await ask({ title: 'Take this announcement back?', text: 'It disappears from the notice list. A device that already showed it cannot forget it.', confirm: 'Take back', danger: true })) return;
    const { error: failed } = await withdrawAnnouncement(a.id);
    if (failed) toast.error(failed); else reload();
  }
  const facts = (list) => <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{list.map(([l, v]) => <div key={l}><dt className="text-slate-600">{l}</dt><dd className="font-display text-xl font-bold text-ink">{v}</dd></div>)}</dl>;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <Card title="Messages of the last 30 days" text={`${data.notices} notices on the website, ${data.unread} of them unread.`} action={<Button small variant="secondary" onClick={test}>Send a test to me</Button>}>
          <div className="space-y-5">{COUNTED.map(([channel, Icon, label, states]) => {
            const some = states.filter((s) => counts[`${channel}_${s}`]);
            return <section key={channel}><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Icon className="h-4 w-4" aria-hidden="true" />{label}</h3>{some.length ? facts(some.map((s) => [STATE[s][1], counts[`${channel}_${s}`]])) : <p className="text-sm text-slate-600">Nothing sent yet.</p>}</section>;
          })}</div>
          <Notice className="mt-5">“Handed over” means that the e-mail provider or the browser’s push service took the message. “In the mailbox” is what the e-mail provider reported afterwards. Nobody can report that a browser notice was seen.</Notice>
        </Card>
        <Card title="Ways to reach members">
          <ul className="divide-y divide-slate-100 text-sm">{[['email', 'E-mail', 'With the same Brevo account as the ticket e-mails'], ['push', 'Browser notices', data.push_ready ? 'Free, through the browsers’ own services' : 'The key pair is made with the first message'], ['sms', 'Codes by SMS', 'Needs an MSG91 account with a registered template. Until then a reviewer confirms each number with a call.']].map(([k, label, text]) => (
            <li key={k} className="flex items-center justify-between gap-4 py-3"><span><span className="block font-semibold text-ink">{label}</span><span className="text-slate-600">{text}</span></span><Switch label={label} on={data[k]} busy={!data.super} onChange={() => toggle(k, label)} /></li>))}</ul>
          <h3 className="mb-2 mt-4 text-sm font-semibold text-ink">What members have chosen</h3>
          {facts([['Members', members.all], ['With a device', members.with_device], ['Want promotions', members.promotions_on], ['Optional e-mail off', members.email_off], ['Ride notices off', members.rides_off], ['Chat notices off', members.chat_off]])}
        </Card>
        <Card title="Unpaid rides" action={data.super ? <Button small variant="secondary" onClick={() => setRule({ limit: data.unpaid_limit || 2, days: data.unpaid_days })}>Change rule</Button> : null}>
          {facts([['Rides', unpaid.rides], ['Members', unpaid.members], ['Amount', rupees(unpaid.paise)]])}
          <p className="mt-4 text-sm text-slate-700">{data.unpaid_limit ? `A member with ${data.unpaid_limit} ride${data.unpaid_limit === 1 ? '' : 's'} unpaid for more than ${data.unpaid_days} days cannot book another paid seat until they pay.` : 'Unpaid rides do not stop anybody from booking. You can switch on such a rule.'} Reminders go out after 1, 3 and 7 days.</p>
        </Card>
        <Card title="Announcements" action={data.super ? <Button small icon={Megaphone} onClick={() => setWriting(true)}>Write one</Button> : null}>
          {announcements.length ? <ul className="divide-y divide-slate-100 text-sm">{announcements.map((a) => <li key={a.id} className="flex items-start justify-between gap-3 py-3"><span><span className="block font-semibold text-ink">{a.title}</span><span className="text-slate-600">{a.kind === 'promotion' ? 'Promotion' : 'Service'}, {a.recipients} member{a.recipients === 1 ? '' : 's'}, {formatAgo(a.created_at)}{a.withdrawn_at ? ', taken back' : ''}</span></span>{a.withdrawn_at || !data.super ? null : <Button small variant="quiet" className="!text-rose-700" onClick={() => withdraw(a)}>Take back</Button>}</li>)}</ul> : <p className="text-sm text-slate-600">None yet.</p>}
        </Card>
      </div>
      <Unpaid onMember={onMember} />
      <Deliveries key={version} />
      <Card title="Reminders" text="Every job and its result in the last 7 days.">
        <ul className="divide-y divide-slate-100 text-sm">{jobs.map((j) => <li key={j.name} className="flex flex-wrap items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className="block text-ink">{JOBS[j.name] ?? j.name}</span><span className="break-words text-slate-600">{j.last_at ? `Last run ${formatAgo(j.last_at)}, ${j.runs} run${j.runs === 1 ? '' : 's'}` : 'Has not run yet'}{j.failed && j.message ? `. ${j.message}` : ''}</span></span>{j.failed ? <Badge tone="red">{j.failed} failed</Badge> : j.last_at ? <Badge tone="green">Works</Badge> : <Badge>Waiting</Badge>}</li>)}</ul>
        {jobs.length ? null : <p className="text-sm text-slate-600">No scheduled jobs on this server.</p>}
        {runs.length ? <><h3 className="mt-5 text-sm font-semibold text-ink">Latest reminder runs</h3><ul className="mt-1 divide-y divide-slate-100 text-sm">{runs.map((r) => {
          const sent = Object.entries(r.counts).filter(([, n]) => n > 0).map(([k, n]) => (k === 'paused' ? REMINDERS[k] : `${n} ${REMINDERS[k] ?? k}`)).join(', ');
          return <li key={r.id} className="py-2"><span className="flex justify-between gap-3"><span className="text-slate-600">{formatRideTime(r.ran_at)}</span><span className="text-right text-ink">{sent || (Object.keys(r.errors).length ? '' : 'Nothing was due')}</span></span>{Object.entries(r.errors).map(([k, m]) => <span key={k} className="block break-words text-rose-700">{REMINDERS[k] ?? k}: {m}</span>)}</li>;
        })}</ul></> : null}
      </Card>
      <Sheet open={writing} title="New announcement" onClose={() => setWriting(false)}><AnnouncementForm onDone={() => { setWriting(false); reload(); }} /></Sheet>
      <Sheet open={Boolean(rule)} title="Unpaid rides" onClose={() => setRule(null)}>
        {rule ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const r = rule; setRule(null); save({ limit: Number(r.limit), days: Number(r.days) }, 'Rule saved'); }}>
            <Field label="Unpaid rides before booking stops" hint="0 switches the rule off"><input required type="number" min="0" max="20" value={rule.limit} onChange={(e) => setRule({ ...rule, limit: e.target.value })} className="rm-input" /></Field>
            <Field label="Days after the ride before it counts"><input required type="number" min="1" max="60" value={rule.days} onChange={(e) => setRule({ ...rule, days: e.target.value })} className="rm-input" /></Field>
            <Notice>Free rides stay open, and nobody is charged extra. The member reads why, and can book again as soon as the ride is paid or questioned.</Notice>
            <Button type="submit" className="w-full">Save rule</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
