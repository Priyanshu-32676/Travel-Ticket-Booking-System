import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import toast from 'react-hot-toast';
import { getNoticeSettings, setNoticeSetting } from '../../services/rideNoticeService';
import { currentPush, pushSupport, switchPushOff, switchPushOn } from '../../utils/pushDevice';
import { Button, Failed, Notice, Skeleton, useLoad } from './ui';

const CHOICES = [
  ['rides', 'Rides', 'Seat requests, reminders before a ride, driver on the way'], ['chat', 'Chat', 'New messages. We never show their text.'],
  ['email', 'E-mail', 'Optional e-mails about your rides'], ['push', 'Browser notices', 'On every device you have switched on'], ['promotions', 'Offers and news', 'Only if you want them. Off for everybody at first.'],
];
const WHY = {
  denied: 'Notices from this website are blocked in this browser. Allow them in the browser’s site settings, then come back.',
  install: 'On an iPhone or iPad, first add this website to your home screen (Share, Add to Home Screen) and open it from there.', none: 'This browser does not support notices. The list on this page and e-mails still work.',
};

export function Switch({ label, on, busy, onChange }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={onChange} className="flex min-h-[44px] shrink-0 items-center gap-2 font-semibold text-ink disabled:opacity-60">{on ? 'On' : 'Off'}<span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 transition-colors ${on ? 'justify-end bg-emerald-700' : 'justify-start bg-slate-400'}`}><span className="h-6 w-6 rounded-full bg-white shadow" /></span></button>;
}

export default function RideNoticeSettings() {
  const { loading, data: first, error, reload } = useLoad(getNoticeSettings);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState('');
  const [here, setHere] = useState(''); // the address of this browser at its push service
  useEffect(() => { currentPush().then((s) => setHere(s?.endpoint ?? '')); }, []);
  if (loading) return <Skeleton n={3} className="h-14" />;
  const data = saved ?? first;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const support = pushSupport();
  const active = data.push && data.devices.some((d) => d.endpoint === here);

  async function change(name) {
    setBusy(name);
    const { data: next, error: failed } = await setNoticeSetting(name, !data[name]);
    setBusy('');
    if (failed) toast.error(failed); else setSaved(next);
  }
  async function device() {
    setBusy('device');
    if (active) {
      await switchPushOff(); setHere('');
      const { data: next } = await getNoticeSettings();
      if (next) setSaved(next);
    } else {
      const { data: next, error: failed } = await switchPushOn(data.push_key);
      if (failed) toast.error(failed); else { setSaved(next); setHere((await currentPush())?.endpoint ?? ''); toast.success('Notices are on for this device'); }
    }
    setBusy('');
  }
  return (
    <div className="space-y-5 text-sm">
      <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
        <h3 className="flex items-center gap-2 font-semibold text-ink"><BellRing className="h-5 w-5" aria-hidden="true" />This device</h3>
        {!data.push_key ? <p className="mt-1 text-slate-700">Browser notices are not available at the moment.</p> : support !== 'ready' ? <p className="mt-1 text-slate-700">{WHY[support]}</p> : (
          <>
            <p className="mt-1 text-slate-700">{active ? 'Notices appear here even when the website is closed, as far as your browser and phone allow it.' : 'Get seat requests, messages and reminders on this device. Your browser asks you to allow it.'}</p>
            <Button small className="mt-3" variant={active ? 'secondary' : 'primary'} busy={busy === 'device'} onClick={device}>{active ? 'Turn off on this device' : 'Turn on for this device'}</Button>
          </>
        )}
        {data.devices.length > (active ? 1 : 0) ? <p className="mt-3 text-slate-600">Also on: {data.devices.filter((d) => d.endpoint !== here).map((d) => d.label).join(', ')}</p> : null}
      </section>
      <ul className="divide-y divide-slate-100">{CHOICES.map(([k, label, text]) => <li key={k} className="flex items-center justify-between gap-4 py-3"><span><span className="block font-semibold text-ink">{label}</span><span className="text-slate-600">{text}</span></span><Switch label={label} on={data[k]} busy={busy === k} onChange={() => change(k)} /></li>)}</ul>
      <Notice title="Always sent">Payments and refunds, cancelled or changed rides, and decisions about your documents, complaints or account. All notices also stay in the list on the website.</Notice>
    </div>
  );
}
