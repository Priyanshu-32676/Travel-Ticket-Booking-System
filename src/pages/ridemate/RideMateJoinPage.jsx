import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, CarFront, IdCard, PhoneCall } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, CheckRow, Field, Notice, Skeleton, useLoad } from '../../components/ridemate/ui';
import { getMyRideProfile, registerRideMember } from '../../services/rideMemberService';

const NEXT = '/customer/ridemate/verification';
const AFTER = [
  [IdCard, 'Upload your identity and age proof', 'A government ID. Only our reviewers can see it.'], [PhoneCall, 'We confirm your phone number', 'We call the number in your YatraSetu profile.'],
  [CarFront, 'Want to drive? Add your licence and vehicle', 'You can do this now or later.'],
];

export default function RideMateJoinPage() {
  const navigate = useNavigate();
  const { loading, data: profile } = useLoad(useCallback(() => getMyRideProfile(), []));
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState({ adult: false, terms: false, privacy: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (profile?.membership_status) navigate(NEXT, { replace: true }); }, [profile, navigate]);
  const tick = (k) => (v) => setAgreed((a) => ({ ...a, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    if (name.trim().length < 2) { setError('Please enter the name other members will see (at least 2 letters).'); return; }
    if (!agreed.adult) { setError('RideMate is only for people who are at least 18 years old.'); return; }
    if (!agreed.terms || !agreed.privacy) { setError('Please accept the Terms and the use of your documents.'); return; }
    setBusy(true);
    const { error: failed } = await registerRideMember({ displayName: name.trim(), termsVersion: 'v1', acceptTerms: agreed.terms, acceptPrivacy: agreed.privacy });
    setBusy(false);
    if (failed && !/duplicate key/i.test(failed)) { setError(failed); return; }
    toast.success('You have joined. Upload your ID next.');
    navigate(NEXT);
  }

  if (loading) return <Skeleton n={1} className="h-96" />;
  return (
    <div className="rm-card mx-auto grid grid-cols-1 max-w-5xl overflow-hidden lg:grid-cols-[1fr_1.2fr]">
      <aside className="bg-ink p-6 text-white sm:p-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Join RideMate</h1>
        <p className="mt-2 text-slate-200">One account for finding rides and offering rides. Everyone is checked before the first ride.</p>
        <h2 className="mt-8 font-semibold">What happens next</h2>
        <ol className="mt-4 space-y-4">{AFTER.map(([Icon, title, text]) => <li key={title} className="flex gap-3"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-glow" aria-hidden="true" /><span><span className="block font-semibold">{title}</span><span className="text-sm text-slate-300">{text}</span></span></li>)}</ol>
      </aside>
      <form noValidate onSubmit={submit} className="space-y-4 p-6 sm:p-8">
        <Field label="Display name" hint="Drivers and passengers see this name. Use your real first name."><input value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} className="rm-input" /></Field>
        <CheckRow checked={agreed.adult} onChange={tick('adult')} label="I am 18 or older" text="We check this on your ID." />
        <CheckRow checked={agreed.terms} onChange={tick('terms')} label="I accept the terms and the safety rules" text={<><Link to="/terms" className="rm-link">Read the terms</Link></>} />
        <CheckRow checked={agreed.privacy} onChange={tick('privacy')} label="YatraSetu may check my documents" text={<>They stay private. <Link to="/privacy" className="rm-link">Privacy policy</Link></>} />
        {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
        <Button type="submit" busy={busy} icon={BadgeCheck} className="w-full">{busy ? 'Saving…' : 'Join RideMate'}</Button>
      </form>
    </div>
  );
}
