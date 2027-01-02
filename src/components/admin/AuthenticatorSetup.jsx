import { useEffect, useId, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { toFriendlyError } from '../../utils/errorMessages';
import { CodeInput } from '../common/ConfirmIdentity';
import { COMPANY } from '../../config/brand';

// Adds an authenticator app (Google Authenticator, Microsoft Authenticator, Aegis...): scan, enter one code, done.
export default function AuthenticatorSetup({ onDone, onCancel }) {
  const [app, setApp] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: old } = await supabase.auth.mfa.listFactors();
      for (const f of (old?.all ?? []).filter((x) => x.status === 'unverified')) await supabase.auth.mfa.unenroll({ factorId: f.id }); // started earlier and never finished
      const { data, error: failed } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `App added ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, issuer: COMPANY });
      if (!active) return;
      if (failed) setError(toFriendlyError(failed, 'The setup could not be started. Please try again later.'));
      else setApp(data);
    })();
    return () => { active = false; };
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const { error: failed } = await supabase.auth.mfa.challengeAndVerify({ factorId: app.id, code: code.replace(/\s/g, '') });
    setBusy(false);
    if (failed) { setCode(''); setError('This code is not right. Check that the clock of your phone sets itself, and enter the next code.'); return; }
    onDone();
  }
  if (!app) return error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <p className="text-sm text-slate-600">Loading...</p>;
  return (
    <form onSubmit={submit} className="space-y-4">
      <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
        <li>Install an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator. It is free.</li>
        <li>Choose &ldquo;Add&rdquo; there and scan this picture.
          <img src={app.totp.qr_code} alt="QR code for your authenticator app" width={192} height={192} className="mt-2 h-48 w-48 rounded-lg border border-slate-200 bg-white p-2" />
          <span className="mt-2 block">On this phone itself? Enter this key in the app: <code className="break-all rounded bg-slate-100 px-1.5 py-0.5">{app.totp.secret}</code></span>
        </li>
        <li><label htmlFor={id}>Enter the 6 digits that the app shows now.</label></li>
      </ol>
      <div className="max-w-xs"><CodeInput id={id} value={code} onChange={setCode} /></div>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={busy || code.replace(/\s/g, '').length !== 6}>{busy ? 'Please wait...' : 'Switch on'}</button>
        {onCancel ? <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button> : null}
      </div>
    </form>
  );
}

export function RecoveryCodes({ codes, onDone }) {
  const [kept, setKept] = useState(false);
  const copy = () => navigator.clipboard.writeText(codes.join('\n')).then(() => toast.success('Codes copied'), () => toast.error('Could not copy'));
  return (
    <div className="space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <p><strong>Your recovery codes.</strong> They are shown only now. If your phone is lost, your password and one of these codes let you in again. Each code works once. Write them on paper, not in a photo or a chat.</p>
      <ul className="grid gap-1 font-mono sm:grid-cols-2">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <label className="flex min-h-[44px] items-center gap-2 font-medium"><input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} className="h-5 w-5" />I have written the codes down</label>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-secondary" onClick={copy}>Copy the codes</button>
        <button type="button" className="btn-primary" disabled={!kept} onClick={onDone}>Done</button>
      </div>
    </div>
  );
}
