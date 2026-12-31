import { useCallback, useEffect, useId, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { toFriendlyError } from '../../utils/errorMessages';
import { appsOf } from '../../utils/identity';
import { CodeInput } from '../common/ConfirmIdentity';
import LoadingState from '../common/LoadingState';
import AuthenticatorSetup from './AuthenticatorSetup';
import { COMPANY } from '../../config/brand';

// Second step of signing in for staff. This is only the screen: the database and every function check it themselves.
export default function StaffGate({ children }) {
  const { signOut } = useAuth();
  const [state, setState] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = (await supabase?.rpc?.('my_staff_session')) ?? {};
    setState(error || !data ? 'ok' : data); // no answer: the pages open and the server decides about their content
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!state) return <LoadingState label="Verifying access..." />;
  if (state !== 'second_step' && state !== 'enroll') return children;
  return (
    <main className="container-page max-w-lg py-12">
      <div className="card-surface space-y-5 p-6">
        {state === 'enroll' ? (
          <>
            <div><h1 className="text-xl font-semibold text-slate-900">Protect your admin account</h1><p className="mt-1 text-sm text-slate-600">Every administrator needs an authenticator app now. This takes about two minutes. Then make your recovery codes under Sign-in security.</p></div>
            <AuthenticatorSetup onDone={load} />
          </>
        ) : <SecondStep onDone={load} />}
        <button type="button" onClick={signOut} className="text-sm font-medium text-slate-600 underline">Log out</button>
      </div>
    </main>
  );
}

function SecondStep({ onDone }) {
  const [lost, setLost] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    let problem = '';
    if (lost) {
      const { data, error: failed } = await supabase.rpc('use_staff_recovery_code', { p_code: value });
      if (failed) problem = /RATE_LIMITED/.test(failed.message) ? 'Too many attempts. Try again in one hour.' : toFriendlyError(failed);
      else if (!data) problem = 'This recovery code is not right, or it was already used.';
    } else {
      const apps = await appsOf();
      let ok = false;
      for (const app of apps) if (!ok) ok = !(await supabase.auth.mfa.challengeAndVerify({ factorId: app.id, code: value.replace(/\s/g, '') })).error;
      if (!ok) problem = 'This code is not right. Wait for the next one and try again.';
    }
    setBusy(false); setValue(''); setError(problem);
    if (!problem) onDone();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><h1 className="text-xl font-semibold text-slate-900">One more step</h1><p className="mt-1 text-sm text-slate-600">{lost ? 'Enter one of the recovery codes that you wrote down. Your old app is removed and you can set up a new one.' : `Open your authenticator app and enter the 6 digits for ${COMPANY}.`}</p></div>
      <div>
        <label htmlFor={id} className="field-label">{lost ? 'Recovery code' : 'Code from your authenticator app'}</label>
        {lost ? <input id={id} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" autoCapitalize="none" maxLength={40} required className="field-input font-mono" /> : <CodeInput id={id} value={value} onChange={setValue} />}
        {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={busy || !value}>{busy ? 'Please wait...' : 'Continue'}</button>
        <button type="button" className="btn-secondary" onClick={() => { setLost(!lost); setValue(''); setError(''); }}>{lost ? 'Use the app instead' : 'Phone lost?'}</button>
      </div>
    </form>
  );
}
