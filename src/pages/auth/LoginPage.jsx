import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PasswordInput from '../../components/common/PasswordInput';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { signInWithEmail } from '../../services/authService';
import { isValidEmail } from '../../utils/validators';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const { isAuthenticated, role, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const emailRef = useRef(null);

  useEffect(() => {
    if (isAuthenticated && role) {
      const fallback = role === 'admin' ? '/admin' : '/customer';
      const from = location.state?.from?.pathname;
      const validFrom =
        from &&
        ((role === 'admin' && from.startsWith('/admin')) ||
          (role === 'customer' && from.startsWith('/customer')))
          ? from
          : null;
      navigate(validFrom || fallback, { replace: true });
    }
  }, [isAuthenticated, role, navigate, location.state]);

  async function handleSubmit(e) {
    e.preventDefault();
    clearSessionExpired();

    const emailError = isValidEmail(email) ? '' : 'Enter a valid email address.';
    const pwError = password ? '' : 'Enter your password.';
    if (emailError || pwError) {
      setErrors({ email: emailError, password: pwError });
      if (emailError) emailRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const { error } = await signInWithEmail({ email, password });
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Signed in successfully.');
  }

  return (
    <div className="container-page max-w-md py-10 sm:py-12">
      <div className="card-surface p-6 sm:p-8">
        <h1 id="login-heading" className="text-2xl font-bold text-slate-900">
          Log in
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Sign in with your registered email address and password.
        </p>

        {sessionExpired ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          >
            Your session has expired. Please log in again.
          </div>
        ) : null}

        <form
          method="POST"
          noValidate
          aria-labelledby="login-heading"
          onSubmit={handleSubmit}
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="login-email" className="field-label">
              Email address <span aria-hidden="true">*</span>
            </label>
            <input
              ref={emailRef}
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((p) => ({ ...p, email: '' }));
              }}
              aria-invalid={errors.email ? 'true' : undefined}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              className="field-input"
            />
            {errors.email ? (
              <p id="login-email-error" className="field-error" role="alert">
                {errors.email}
              </p>
            ) : null}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="field-label">
                Password <span aria-hidden="true">*</span>
              </label>
              <Link
                to="/forgot-password"
                className="mb-1.5 text-xs font-medium text-brand-800 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: '' }));
              }}
              error={errors.password}
            />
            {errors.password ? (
              <p id="login-password-error" className="field-error" role="alert">
                {errors.password}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full"
          >
            {submitting ? 'Signing in...' : 'Log in'}
          </button>
        </form>

        <p className="mt-5 text-sm text-slate-600">
          Need an account?{' '}
          <Link to="/register" className="font-medium text-brand-800 hover:underline">
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
