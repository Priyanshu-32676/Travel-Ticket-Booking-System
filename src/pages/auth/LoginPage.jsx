import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import AuthLayout from '../../components/auth/AuthLayout';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { signInWithEmail } from '../../services/authService';

export default function LoginPage() {
  useDocumentTitle('Log In — YatraSetu Travels');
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
        <h1 className="text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Welcome back!</h1>
        <p className="mt-1.5 text-sm text-[#64748B]">Log in to manage your journeys with YatraSetu.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-xs font-bold text-[#0B1739]">Email address</label>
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
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-4 text-sm text-[#0F172A] focus:border-[#0B1739] focus:outline-none focus:ring-2 focus:ring-[#0B1739]/15"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-bold text-[#0B1739]">Password</label>
              <Link to="/forgot-password" className="text-xs font-semibold text-[#F97316] hover:underline">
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
                className="h-12 w-full rounded-xl border border-slate-300 pl-11 pr-11 text-sm text-[#0F172A] focus:border-[#0B1739] focus:outline-none focus:ring-2 focus:ring-[#0B1739]/15"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:text-[#0B1739]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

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
            {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Signing in...</> : 'Log In'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[#64748B]">
          Don&apos;t have an account?{' '}
          <Link to="/register" state={location.state} className="font-bold text-[#F97316] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
