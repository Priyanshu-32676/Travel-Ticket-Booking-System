import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, Phone, User } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { registerCustomer } from '../../services/authService';
import { normalizePhoneE164 } from '../../utils/formatters';

function getPasswordStrength(pw) {
  if (!pw) return null;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Weak', color: 'text-[#DC2626]', bar: 'bg-[#DC2626] w-1/3' };
  if (score <= 3) return { label: 'Moderate', color: 'text-amber-600', bar: 'bg-amber-500 w-2/3' };
  return { label: 'Strong', color: 'text-[#12B76A]', bar: 'bg-[#12B76A] w-full' };
}

export default function RegisterPage() {
  useDocumentTitle('Create Account — YatraSetu Travels');
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  const [countryCode, setCountryCode] = useState('+91');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const strength = getPasswordStrength(form.password);
  const passwordsMatch = form.confirmPassword.length > 0 && form.password === form.confirmPassword;

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!form.fullName.trim() || !form.email.trim() || !form.phone.trim()) {
      setError('Please fill in your full name, email address, and mobile number.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!form.acceptedTerms) {
      setError('Please agree to the Terms and Conditions and Privacy Policy.');
      return;
    }

    const normalizedPhone = normalizePhoneE164(form.phone, countryCode);
    setSubmitting(true);
    const { data, error: signUpErr } = await registerCustomer({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      phone: normalizedPhone,
      password: form.password,
    });
    setSubmitting(false);

    if (signUpErr) {
      setError(signUpErr);
      return;
    }

    navigate('/verify-email', {
      state: { email: form.email.trim(), sessionCreated: Boolean(data?.session) },
    });
  }

  return (
    <AuthLayout
      headlineStart="Every great journey"
      headlineHighlight="begins with a step."
      description="Create your YatraSetu account to request bookings, receive quotations, and download digital tickets."
    >
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Create your account</h1>
        <p className="mt-1 text-sm text-[#64748B]">Join YatraSetu and make travel planning easier.</p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
          <div>
            <label htmlFor="reg-name" className="block text-xs font-bold text-[#0B1739]">Full Name</label>
            <div className="relative mt-1">
              <User className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                required
                value={form.fullName}
                onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                placeholder="Your full name"
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-4 text-sm focus:border-[#0B1739] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-bold text-[#0B1739]">Email Address</label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="you@example.com"
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-4 text-sm focus:border-[#0B1739] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-phone" className="block text-xs font-bold text-[#0B1739]">Mobile Number</label>
            <div className="mt-1 flex gap-2">
              <select
                aria-label="Country code"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="h-12 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-sm font-semibold text-[#0B1739]"
              >
                <option value="+91">+91 (IN)</option>
                <option value="+1">+1 (US)</option>
                <option value="+44">+44 (UK)</option>
                <option value="+971">+971 (AE)</option>
              </select>
              <div className="relative flex-1">
                <Phone className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="9876543210"
                  className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-4 text-sm focus:border-[#0B1739] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-bold text-[#0B1739]">Password</label>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Minimum 8 characters"
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-11 text-sm focus:border-[#0B1739] focus:outline-none"
              />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-3 rounded-lg p-1 text-slate-500">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {strength ? (
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div className={`h-full transition-all ${strength.bar}`} />
                </div>
                <span className={`text-[11px] font-bold ${strength.color}`}>{strength.label}</span>
              </div>
            ) : null}
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-bold text-[#0B1739]">Confirm Password</label>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="reg-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={form.confirmPassword}
                onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                placeholder="Re-enter your password"
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-11 text-sm focus:border-[#0B1739] focus:outline-none"
              />
              <button type="button" aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setShowConfirm((v) => !v)} className="absolute right-3 top-3 rounded-lg p-1 text-slate-500">
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {form.confirmPassword ? (
              <p className={`mt-1 text-[11px] font-semibold ${passwordsMatch ? 'text-[#12B76A]' : 'text-[#DC2626]'}`}>
                {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
              </p>
            ) : null}
          </div>

          <label className="flex items-start gap-2 text-xs text-[#64748B]">
            <input
              type="checkbox"
              checked={form.acceptedTerms}
              onChange={(e) => setForm((f) => ({ ...f, acceptedTerms: e.target.checked }))}
              className="mt-0.5"
            />
            <span>
              I agree to the{' '}
              <Link to="/terms" target="_blank" rel="noopener noreferrer" className="font-bold text-[#0B1739] underline">Terms and Conditions</Link>
              {' '}and{' '}
              <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="font-bold text-[#0B1739] underline">Privacy Policy</Link>.
            </span>
          </label>

          {error ? (
            <div role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-[#DC2626]">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] text-sm font-bold text-white shadow-sm transition hover:bg-[#C2410C] disabled:opacity-60"
          >
            {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating Account...</> : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#64748B]">
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-bold text-[#F97316] hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
