import { useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { humanCheck } from '../../utils/humanCheck';
import { toFriendlyError } from '../../utils/errorMessages';
import { appsOf, onIdentityNeeded } from '../../utils/identity';
import PasswordInput from './PasswordInput';

// "Please confirm that it is you": the code of the authenticator app, or the password for people without one.
export default function ConfirmIdentity() {
  const [apps, setApps] = useState(null); // null: closed
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const waiting = useRef([]);
  const id = useId();

  useEffect(() => onIdentityNeeded(() => new Promise((done) => {
    waiting.current.push(done);
    if (waiting.current.length > 1) return; // several requests at once ask one time
    appsOf().catch(() => []).then((list) => { setValue(''); setError(''); setApps(list); });
  })), []);
  useEffect(() => { if (apps && !box.current?.open) box.current?.showModal(); if (!apps && box.current?.open) box.current.close(); }, [apps]);

  function finish(token) { setApps(null); setValue(''); waiting.current.splice(0).forEach((done) => done(token)); }
  async function submit(e) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true); setError('');
    let last = null;
    if (apps.length) for (const app of apps) { last = await supabase.auth.mfa.challengeAndVerify({ factorId: app.id, code: value.replace(/\s/g, '') }); if (!last.error) break; }
    else {
      const { data } = await supabase.auth.getUser();
      last = await humanCheck().then((options) => supabase.auth.signInWithPassword({ email: data?.user?.email ?? '', password: value, options })).catch((error) => ({ error }));
    }
    const { data } = last.error ? {} : await supabase.auth.getSession();
    setBusy(false);
    if (data?.session) finish(data.session.access_token);
    else { setValue(''); setError(apps.length ? 'This code is not right. Wait for the next one and try again.' : toFriendlyError(last.error, 'This password is not right.')); }
  }
  return (
    <dialog ref={box} aria-labelledby={`${id}t`} onCancel={(e) => { e.preventDefault(); if (!busy) finish(null); }} className="dialog">
      {apps ? (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <h2 id={`${id}t`} className="text-lg font-semibold">Please confirm that it is you</h2>
            <p className="mt-2 text-sm text-slate-600">This protects money and personal data when a device is left open.</p>
          </div>
          <div>
            <label htmlFor={`${id}v`} className="field-label">{apps.length ? 'Code from your authenticator app' : 'Your password'}</label>
            {apps.length ? <CodeInput id={`${id}v`} value={value} onChange={setValue} /> : <PasswordInput id={`${id}v`} name="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="current-password" required />}
            {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => finish(null)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || !value}>{busy ? 'Please wait...' : 'Confirm'}</button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}

export function CodeInput({ id, value, onChange }) {
  return <input id={id} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, ''))} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required placeholder="123 456" className="field-input tracking-widest" />;
}
