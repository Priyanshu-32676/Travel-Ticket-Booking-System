import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PasswordInput from '../../components/common/PasswordInput';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { signInWithEmailOrPhone } from '../../services/authService';
import { looksLikeEmail } from '../../utils/formatters';
import { isValidEmail, isValidPhone } from '../../utils/validators';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const { isAuthenticated, role, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const identifierRef = useRef(null);

  useEffect(() => {
    if (isAuthenticated) {
      const fallback = role === 'admin' ? '/admin' : '/customer';
      const from = location.state?.from?.pathname;
      navigate(from || fallback, { replace: true });
    }
  }, [isAuthenticated, role, navigate, location.state]);

  function validateIdentifier(value) {
    const trimmed = value.trim();
    if (!trimmed) return 'Enter your email address or mobile number.';
    if (looksLikeEmail(trimmed)) {
      return isValidEmail(trimmed) ? '' : 'Enter a valid email address.';
    }
    return isValidPhone(trimmed)
      ? ''
      : 'Enter a valid mobile number (e.g. 9876543210 or +919876543210).';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    clearSessionExpired();

    const idError = validateIdentifier(identifier);
    const pwError = password ? '' : 'Enter your password.';
    if (idError || pwError) {
      setErrors({ identifier: idError, password: pwError });
      if (idError) identifierRef.current?.focus();
      return;
    }

    setSubmitting(true);
    const { error } = await signInWithEmailOrPhone({ identifier, password });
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
          Sign in with your registered email address or mobile number.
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
            <label htmlFor="login-identifier" className="field-label">
              Email or mobile number <span aria-hidden="true">*</span>
            </label>
            <input
              ref={identifierRef}
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="name@example.com or 9876543210"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (errors.identifier) setErrors((p) => ({ ...p, identifier: '' }));
              }}
              aria-invalid={errors.identifier ? 'true' : undefined}
              aria-describedby={errors.identifier ? 'login-identifier-error' : undefined}
              className="field-input"
            />
            {errors.identifier ? (
              <p id="login-identifier-error" className="field-error" role="alert">
                {errors.identifier}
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
