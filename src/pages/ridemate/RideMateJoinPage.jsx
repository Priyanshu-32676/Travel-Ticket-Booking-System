import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Car, Users, Compass, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import ridemateHero from '../../assets/ridemate-hero.png';
import { registerRideMember } from '../../services/rideMemberService';

const PREFERENCES = [
  { id: 'find', title: 'Find a Ride', desc: 'I need someone travelling in my direction.', icon: Users },
  { id: 'offer', title: 'Offer a Ride', desc: 'I have a vehicle and available seats to share.', icon: Car },
  { id: 'both', title: 'Both', desc: 'I want to find rides and offer rides.', icon: Compass },
];

export default function RideMateJoinPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState('');
  const [dob, setDob] = useState('');
  const [preference, setPreference] = useState('both');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function isAdult(dateStr) {
    if (!dateStr) return false;
    const birth = new Date(dateStr);
    if (Number.isNaN(birth.getTime()) || birth > new Date()) return false;
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 18);
    return birth <= cutoff;
  }

  function handleNextFromStep1() {
    setError('');
    if (displayName.trim().length < 2) {
      setError('Please enter your preferred display name (at least 2 characters).');
      return;
    }
    if (!isAdult(dob)) {
      setError('You must be at least 18 years old to join RideMate.');
      return;
    }
    setStep(2);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!acceptTerms || !acceptPrivacy) {
      setError('Please accept the Terms, Safety Guidelines, and Privacy consent.');
      return;
    }
    setSubmitting(true);
    const { error: regErr } = await registerRideMember({
      displayName: displayName.trim(),
      termsVersion: 'v1',
      acceptTerms,
      acceptPrivacy,
    });
    setSubmitting(false);
    if (regErr && /duplicate key/i.test(regErr)) {
      navigate('/customer/ridemate/verification', { replace: true });
      return;
    }
    if (regErr) {
      setError(regErr);
      return;
    }
    toast.success('Welcome to RideMate! Complete your verification next.');
    navigate('/customer/ridemate/verification');
  }

  return (
    <RideMateLayout>
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid lg:grid-cols-12">
        {/* Left Navy Panel */}
        <div className="hidden bg-[#0B1739] p-8 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
          <div>
            <span className="inline-block rounded-full bg-[#142653] px-3 py-1 text-xs font-semibold text-[#FF9158]">
              YatraSetu RideMate
            </span>
            <h1 className="mt-4 text-3xl font-extrabold">Welcome to RideMate!</h1>
            <p className="mt-2 text-sm text-slate-300">
              Let&apos;s get your profile ready for a better shared journey.
            </p>
            <img src={ridemateHero} alt="RideMate shared mobility" className="mt-6 h-auto w-full object-contain" />
          </div>
          <div className="mt-6 flex items-center gap-2 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 text-[#12B76A]" />
            <span>Your personal verification documents are private and accessible only to authorized reviewers.</span>
          </div>
        </div>

        {/* Right Wizard Panel */}
        <div className="p-6 sm:p-8 lg:col-span-7">
          <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-4 text-xs font-bold">
            {[
              { n: 1, label: '01 Personal Details' },
              { n: 2, label: '02 Ride Preferences' },
              { n: 3, label: '03 Review & Submit' },
            ].map((s) => (
              <span key={s.n} className={step === s.n ? 'text-[#FF6B2C]' : step > s.n ? 'text-[#12B76A]' : 'text-[#667085]'}>
                {s.label}
              </span>
            ))}
          </div>

          {step === 1 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Personal Details</h2>
              <div>
                <label className="block text-sm font-semibold text-[#101828]">Preferred Display Name *</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your preferred name"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1739] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#101828]">Date of Birth (18+ Required) *</label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B1739] focus:outline-none"
                />
              </div>
              {error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
              <button
                type="button"
                onClick={handleNextFromStep1}
                className="w-full rounded-xl bg-[#FF6B2C] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#FF9158]"
              >
                Continue to Preferences
              </button>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">How do you plan to use RideMate?</h2>
              <p className="text-xs text-[#667085]">You can change this anytime. Both passenger and vehicle-owner features remain available.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {PREFERENCES.map((p) => {
                  const Icon = p.icon;
                  const selected = preference === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPreference(p.id)}
                      className={`relative rounded-2xl border-2 p-4 text-left transition ${
                        selected ? 'border-[#FF6B2C] bg-orange-50/40' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {selected ? (
                        <span className="absolute right-3 top-3 rounded-full bg-[#FF6B2C] p-0.5 text-white">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      ) : null}
                      <Icon className="h-6 w-6 text-[#0B1739]" aria-hidden="true" />
                      <div className="mt-3 text-sm font-bold text-[#101828]">{p.title}</div>
                      <div className="mt-1 text-xs text-[#667085]">{p.desc}</div>
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setStep(1)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-[#101828]">
                  Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="flex-1 rounded-xl bg-[#FF6B2C] py-3 text-sm font-bold text-white hover:bg-[#FF9158]">
                  Continue to Review
                </button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="text-xl font-bold text-[#101828]">Review &amp; Submit</h2>
              <div className="rounded-2xl border border-slate-200 bg-[#F7F9FC] p-4 text-sm">
                <div className="flex justify-between py-1">
                  <span className="text-[#667085]">Display Name</span>
                  <span className="font-semibold text-[#101828]">{displayName}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#667085]">Date of Birth</span>
                  <span className="font-semibold text-[#101828]">{dob}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#667085]">Preference</span>
                  <span className="font-semibold capitalize text-[#101828]">{preference}</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-sm text-[#101828]">
                <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-1" />
                <span>
                  I accept the <Link to="/terms" className="text-[#0B1739] underline">Terms &amp; Conditions</Link> and RideMate Safety Guidelines.
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-sm text-[#101828]">
                <input type="checkbox" checked={acceptPrivacy} onChange={(e) => setAcceptPrivacy(e.target.checked)} className="mt-1" />
                <span>
                  I consent to private verification document processing under the <Link to="/privacy" className="text-[#0B1739] underline">Privacy Policy</Link>.
                </span>
              </label>

              {error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setStep(2)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-[#101828]">
                  Back
                </button>
                <button type="submit" disabled={submitting} className="flex-1 rounded-xl bg-[#FF6B2C] py-3 text-sm font-bold text-white hover:bg-[#FF9158] disabled:opacity-50">
                  {submitting ? 'Submitting...' : 'Join RideMate'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </RideMateLayout>
  );
}
