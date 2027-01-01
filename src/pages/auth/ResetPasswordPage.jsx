import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { updatePassword } from '../../services/authService';
import { validatePassword } from '../../utils/validators';
import { BRAND } from '../../config/brand';

export default function ResetPasswordPage() {
  useDocumentTitle('Reset Password');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    const pwError = validatePassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const { error: updErr } = await updatePassword(password);
    setSubmitting(false);
    if (updErr) {
      setError(updErr);
      return;
    }
    setDone(true);
  }

  return (
    <AuthLayout
      headlineStart="Secure your"
      headlineHighlight="account."
      description={`Choose a strong new password to protect your ${BRAND} bookings.`}
    >
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">Create a new password</h1>
        <p className="mt-1.5 text-sm text-slate-600">Enter and confirm your new password below.</p>

        {done ? (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#12B76A]" />
            <p className="mt-3 text-sm font-bold text-ink">Password updated</p>
            <Link to="/login" className="mt-4 inline-block rounded-xl bg-glow px-5 py-2.5 text-xs font-bold text-ink">
              Return to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="reset-password" className="block text-sm font-semibold text-ink">New password</label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 w-full rounded-lg border border-slate-300 pl-11 pr-11 text-base sm:text-sm focus:border-ink focus:outline-none"
                />
                <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-3 rounded-lg p-1 text-slate-500">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-confirm" className="block text-sm font-semibold text-ink">Confirm new password</label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  id="reset-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-12 w-full rounded-lg border border-slate-300 pl-11 pr-11 text-base sm:text-sm focus:border-ink focus:outline-none"
                />
                <button type="button" aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setShowConfirm((v) => !v)} className="absolute right-3 top-3 rounded-lg p-1 text-slate-500">
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-[#DC2626]">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-glow text-base font-semibold text-ink hover:bg-glow-strong disabled:opacity-60"
            >
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Updating...</> : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
