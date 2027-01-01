import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, Mail } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { requestPasswordReset } from '../../services/authService';
import { isValidEmail } from '../../utils/validators';
import { BRAND } from '../../config/brand';

export default function ForgotPasswordPage() {
  useDocumentTitle('Forgot Password');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (!isValidEmail(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    const { error: resetErr } = await requestPasswordReset(email.trim());
    setSubmitting(false);
    if (resetErr) {
      setError(resetErr);
      return;
    }
    setSent(true);
  }

  return (
    <AuthLayout
      headlineStart="Reset your"
      headlineHighlight="password."
      description={`We'll help you regain access to your ${BRAND} account securely.`}
    >
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">Forgot your password?</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Enter your registered email address and we&apos;ll send you instructions to reset your password.
        </p>

        {sent ? (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" />
            <p className="mt-3 text-sm font-bold text-ink">Reset link sent</p>
            <p className="mt-1 text-xs text-slate-600">
              If an account exists for that email, you will receive password reset instructions shortly.
            </p>
            <Link to="/login" className="mt-4 inline-block text-xs font-bold text-action-700 hover:underline">
              Back to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="forgot-email" className="block text-sm font-semibold text-ink">Email address</label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-12 w-full rounded-lg border border-slate-300 pl-11 pr-4 text-base sm:text-sm focus:border-ink focus:outline-none"
                />
              </div>
            </div>

            {error ? (
              <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-glow text-base font-semibold text-ink hover:bg-glow-strong disabled:opacity-60"
            >
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending...</> : 'Send Reset Link'}
            </button>

            <p className="text-center text-sm text-slate-600">
              <Link to="/login" className="font-bold text-ink hover:underline">Back to Login</Link>
            </p>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
