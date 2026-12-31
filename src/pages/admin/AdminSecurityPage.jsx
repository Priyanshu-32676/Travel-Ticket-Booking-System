import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import AuthenticatorSetup, { RecoveryCodes } from '../../components/admin/AuthenticatorSetup';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { supabase } from '../../lib/supabase';
import { toFriendlyError } from '../../utils/errorMessages';
import { appsOf, confirmFirst } from '../../utils/identity';

const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const device = (agent = '') => {
  const system = [[/Android/, 'Android'], [/iPhone|iPad/, 'iPhone or iPad'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']].find(([r]) => r.test(agent))?.[1];
  const browser = [[/Edg\//, 'Edge'], [/Firefox/, 'Firefox'], [/Chrome/, 'Chrome'], [/Safari/, 'Safari']].find(([r]) => r.test(agent))?.[1];
  return [browser, system].filter(Boolean).join(' on ') || 'Unknown device';
};

export default function AdminSecurityPage() {
  const [data, setData] = useState(null);
  const [apps, setApps] = useState([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [codes, setCodes] = useState(null);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: d, error: failed }, list] = await Promise.all([supabase.rpc('get_staff_security'), appsOf().catch(() => [])]);
    if (failed) setError(toFriendlyError(failed)); else { setError(''); setData(d); setApps(list); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(work, done) {
    setBusy(true);
    const { data: d, error: failed } = await work();
    setBusy(false); setAsking(null);
    if (failed) toast.error(typeof failed === 'string' ? failed : /VALIDATION_ERROR|FORBIDDEN/.test(failed.message) ? failed.message.replace(/^[A-Z_]+: /, '') : toFriendlyError(failed));
    else { toast.success(done); load(); }
    return failed ? null : d;
  }
  const newCodes = async () => { const list = await run(() => supabase.rpc('create_staff_recovery_codes'), 'New recovery codes made'); if (list) setCodes(list); };
  const added = async () => { setAdding(false); await load(); await newCodes(); };
  const own = (work) => async () => ((await confirmFirst()) ? work() : { error: 'Nothing was changed, because it was not confirmed that it is you.' });

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <LoadingState label="Loading..." />;
  const on = apps.length > 0;
  return (
    <div className="max-w-3xl space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Sign-in security</h1><p className="mt-1 text-sm text-slate-600">With an authenticator app a stolen password is not enough to open the admin pages.</p></div>

      <section className="card-surface space-y-4 p-5" aria-labelledby="app-title">
        <h2 id="app-title" className="text-lg font-semibold text-slate-900">Authenticator app: {on ? 'on' : 'off'}</h2>
        {apps.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
            <span>{a.friendly_name || 'Authenticator app'}</span>
            <button type="button" className="btn-secondary" onClick={() => setAsking({ title: 'Remove this app?', message: apps.length > 1 ? 'The other app keeps working.' : 'After this only your password protects the admin pages.', label: 'Remove', go: () => run(own(() => supabase.auth.mfa.unenroll({ factorId: a.id })), 'App removed') })}>Remove</button>
          </div>
        ))}
        {codes ? <RecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : null}
        {adding ? <AuthenticatorSetup onDone={added} onCancel={() => setAdding(false)} /> : <button type="button" className={on ? 'btn-secondary' : 'btn-primary'} onClick={() => setAdding(true)}>{on ? 'Add a second phone' : 'Set up now'}</button>}
        {on && !codes ? (
          <div className="border-t border-slate-200 pt-4 text-sm text-slate-700">
            <p>{data.recovery_left ? `${data.recovery_left} recovery codes left.` : 'You have no recovery codes. Without them a lost phone locks you out.'}</p>
            <button type="button" className={`mt-3 ${data.recovery_left ? 'btn-secondary' : 'btn-primary'}`} disabled={busy} onClick={newCodes}>Make new recovery codes</button>
          </div>
        ) : null}
      </section>

      <section className="card-surface space-y-3 p-5" aria-labelledby="devices-title">
        <h2 id="devices-title" className="text-lg font-semibold text-slate-900">Where you are signed in</h2>
        <ul className="divide-y divide-slate-200 text-sm">{data.sessions.map((s) => <li key={s.since + s.device} className="py-2.5"><strong className="font-medium">{device(s.device)}{s.this ? ' (this device)' : ''}</strong><span className="block text-slate-600">Since {when(s.since)}, last used {when(s.last_used)}</span></li>)}</ul>
        {data.sessions.length > 1 ? <button type="button" className="btn-secondary" disabled={busy} onClick={() => run(() => supabase.auth.signOut({ scope: 'others' }), 'All other devices are signed out')}>Sign out all other devices</button> : null}
      </section>

      {data.super_admin ? (
        <section className="card-surface space-y-3 p-5" aria-labelledby="team-title">
          <h2 id="team-title" className="text-lg font-semibold text-slate-900">All administrators</h2>
          <ul className="divide-y divide-slate-200 text-sm">{(data.staff ?? []).map((s, i) => <li key={`${s.name}${i}`} className="flex justify-between gap-3 py-2.5"><span>{s.name}</span><span className={s.second_step ? 'text-green-800' : 'text-amber-800'}>{s.second_step ? 'App is on' : 'Password only'}</span></li>)}</ul>
          <p className="text-sm text-slate-600">{data.required ? 'Every administrator must use an app. Someone without one is asked to set it up at the next visit.' : 'You can make the app a rule for everybody. First set up your own app and write down your recovery codes.'}</p>
          <button type="button" className={data.required ? 'btn-secondary' : 'btn-primary'} disabled={busy || (!data.required && (!on || !data.recovery_left))} onClick={() => run(() => supabase.rpc('set_staff_second_step_rule', { p_required: !data.required }), 'Saved')}>{data.required ? 'Make the app optional' : 'Make the app a rule for everybody'}</button>
        </section>
      ) : null}
      <ConfirmDialog open={Boolean(asking)} title={asking?.title} message={asking?.message} confirmLabel={asking?.label} busy={busy} onConfirm={() => asking.go()} onCancel={() => setAsking(null)} />
    </div>
  );
}
