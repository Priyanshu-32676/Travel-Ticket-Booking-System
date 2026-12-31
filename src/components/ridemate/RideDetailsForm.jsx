import { useState } from 'react';
import { Button, CheckRow, Field, Notice } from './ui';
import { istDate } from '../../utils/rideFormat';

const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
export const MEMBER_CATEGORY = { college_student: 'College student', working_professional: 'Working professional', self_employed: 'Self-employed', other: 'Something else' };
const EMPTY = { display_name: '', legal_name: '', date_of_birth: '', city: '', state: '', member_category: '', college_name: '', roll_number: '', course: '', academic_year: '', graduation_year: '', college_email: '' };
const adultBefore = () => { const [y, ...rest] = istDate().split('-'); return [Number(y) - 18, ...rest].join('-'); };

// The first thing that is wrong, in the order of the form. The server checks everything again.
export function detailsProblem(f) {
  if (f.legal_name.trim().length < 3) return 'Enter your full name as it is on your ID.';
  if (f.display_name.trim().length < 2) return 'Enter the name other members see (at least 2 letters).';
  if (!f.legal_name.toLowerCase().includes(f.display_name.trim().split(' ')[0].toLowerCase())) return 'The name other members see must be part of your full name.';
  if (!f.date_of_birth) return 'Enter your date of birth.';
  if (f.date_of_birth > adultBefore()) return 'RideMate is only for people who are at least 18 years old.';
  if (f.city.trim().length < 2 || !f.state) return 'Enter your city and state.';
  if (!f.member_category) return 'Choose what you do.';
  if (f.member_category === 'college_student') {
    if ([f.college_name, f.course].some((v) => v.trim().length < 2) || f.roll_number.trim().length < 2) return 'Fill in your college, roll number and course.';
    if (!f.academic_year || !f.graduation_year) return 'Choose your year of study and the year you finish.';
  }
  return '';
}

// Used to join and later to correct the details. `consents` adds the three agreements of a new member.
export default function RideDetailsForm({ profile, student, consents = false, submitLabel, onSubmit, note }) {
  const [f, setF] = useState(() => Object.fromEntries(Object.entries({ ...EMPTY, ...profile, ...student }).filter(([k]) => k in EMPTY).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)])));
  const [agreed, setAgreed] = useState({ terms: !consents, privacy: !consents, safety: Boolean(profile?.safety_accepted_at) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })), className: 'rm-input' });
  const tick = (k) => (v) => setAgreed((a) => ({ ...a, [k]: v }));
  const year = Number(istDate().slice(0, 4));

  async function submit(e) {
    e.preventDefault();
    const wrong = detailsProblem(f) || (!agreed.terms || !agreed.privacy ? 'Please accept the Terms and the use of your documents.' : !agreed.safety ? 'Please accept the safety rules.' : '');
    setError(wrong);
    if (wrong) return;
    setBusy(true);
    const { display_name: displayName, ...details } = f;
    const failed = await onSubmit({ displayName: displayName.trim(), details: { ...details, accept_safety: true } });
    setBusy(false);
    setError(failed || '');
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <Field label="Full name" hint="Exactly as on your government ID. Only our reviewers see it."><input {...bind('legal_name')} maxLength={120} autoComplete="name" /></Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Display name" hint="Other members see this first name."><input {...bind('display_name')} maxLength={60} autoComplete="given-name" /></Field>
        <Field label="Date of birth" hint="You must be 18 or older."><input {...bind('date_of_birth')} type="date" min="1920-01-01" max={adultBefore()} autoComplete="bday" /></Field>
        <Field label="City"><input {...bind('city')} maxLength={80} autoComplete="address-level2" /></Field>
        <Field label="State"><select {...bind('state')} autoComplete="address-level1"><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      </div>
      <fieldset><legend className="text-sm font-semibold text-ink">What do you do?</legend>
        <div className="mt-2 flex flex-wrap gap-2">{Object.entries(MEMBER_CATEGORY).map(([k, l]) => <button key={k} type="button" aria-pressed={f.member_category === k} onClick={() => setF((x) => ({ ...x, member_category: k }))} className="rm-chip">{l}</button>)}</div>
      </fieldset>
      {f.member_category === 'college_student' ? (
        <div className="grid grid-cols-1 gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
          <Field label="College" className="sm:col-span-2"><input {...bind('college_name')} maxLength={160} /></Field>
          <Field label="Roll number"><input {...bind('roll_number')} maxLength={40} autoComplete="off" /></Field>
          <Field label="Course"><input {...bind('course')} maxLength={100} placeholder="B.Tech CSE" /></Field>
          <Field label="Year of study"><select {...bind('academic_year')}><option value="">Choose</option>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>Year {n}</option>)}</select></Field>
          <Field label="You finish in"><select {...bind('graduation_year')}><option value="">Choose</option>{Array.from({ length: 9 }, (_, i) => year + i).map((n) => <option key={n}>{n}</option>)}</select></Field>
          <Field label="College e-mail (optional)" className="sm:col-span-2"><input {...bind('college_email')} type="email" maxLength={160} /></Field>
        </div>
      ) : null}
      {consents ? (
        <>
          <CheckRow checked={agreed.terms} onChange={tick('terms')} label="I accept the terms" text={<a href="/terms" target="_blank" rel="noreferrer" className="rm-link">Read the terms</a>} />
          <CheckRow checked={agreed.privacy} onChange={tick('privacy')} label="YatraSetu may check my documents" text={<>They stay private. <a href="/privacy" target="_blank" rel="noreferrer" className="rm-link">Privacy policy</a></>} />
        </>
      ) : null}
      {profile?.safety_accepted_at ? null : <CheckRow checked={agreed.safety} onChange={tick('safety')} label="I follow the safety rules" text="I check the driver, vehicle and code before a ride, wear a helmet or seat belt, treat people with respect, and report problems." />}
      {note ? <p className="text-sm text-slate-600">{note}</p> : null}
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      <Button type="submit" busy={busy} className="w-full">{busy ? 'Saving…' : submitLabel}</Button>
    </form>
  );
}
