import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import AuthLayout from '../../components/auth/AuthLayout';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { signInWithEmail } from '../../services/authService';
import { BRAND } from '../../config/brand';

export default function LoginPage() {
  useDocumentTitle('Log In');
  const { isAuthenticated, role, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (sessionExpired) {
      toast.error('Your session expired due to inactivity. Please log in again.');
      clearSessionExpired();
    }
  }, [sessionExpired, clearSessionExpired]);

  useEffect(() => {
    if (!isAuthenticated || !role) return;
    const from = location.state?.from?.pathname;
    const isSafeInternal = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//');
    const validFrom = isSafeInternal && (role === 'admin' ? from.startsWith('/admin') : !from.startsWith('/admin'))
      ? from
      : null;
    const fallback = role === 'admin' ? '/admin' : '/customer';
    navigate(validFrom || fallback, {
      replace: true,
      state: validFrom ? location.state?.from?.state : undefined,
    });
  }, [isAuthenticated, role, navigate, location.state]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    const { error: signInErr } = await signInWithEmail({ email: email.trim(), password });
    setSubmitting(false);
    if (signInErr) {
      setError(signInErr);
    }
  }

  return (
    <AuthLayout>
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">Welcome back!</h1>
        <p className="mt-1.5 text-sm text-slate-600">Log in to manage your journeys with {BRAND}.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-sm font-semibold text-ink">Email address</label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-12 w-full rounded-lg border border-slate-300 pl-11 pr-4 text-base sm:text-sm text-[#101828] focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-sm font-semibold text-ink">Password</label>
              <Link to="/forgot-password" className="text-sm font-semibold text-action-700 hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="h-12 w-full rounded-lg border border-slate-300 pl-11 pr-11 text-base sm:text-sm text-[#101828] focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-glow text-base font-semibold text-ink shadow-sm transition hover:bg-glow-strong disabled:opacity-60"
          >
            {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in...</> : 'Log In'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Don&apos;t have an account?{' '}
          <Link to="/register" state={location.state} className="font-bold text-action-700 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
