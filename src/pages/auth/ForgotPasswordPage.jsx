import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { requestPasswordReset } from '../../services/authService';
import { isValidEmail } from '../../utils/validators';

export default function ForgotPasswordPage() {
  useDocumentTitle('Forgot password');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    const { error: resetError } = await requestPasswordReset(email);
    setSubmitting(false);

    if (resetError) {
      toast.error(resetError);
      return;
    }

    setSent(true);
    toast.success('If an account exists for that email, a reset link has been sent.');
  }

  return (
    <div className="container-page max-w-md py-10 sm:py-12">
      <div className="card-surface p-6 sm:p-8">
        <h1 id="forgot-heading" className="text-2xl font-bold text-slate-900">
          Forgot password
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your registered email address to receive a password reset link.
        </p>

        {sent ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              Check your email inbox for the password reset link.
            </p>
            <Link to="/login" className="btn-secondary w-full">
              Back to Log in
            </Link>
          </div>
        ) : (
          <form
            method="POST"
            noValidate
            aria-labelledby="forgot-heading"
            onSubmit={handleSubmit}
            className="mt-6 space-y-4"
          >
            <div>
              <label htmlFor="forgot-email" className="field-label">
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? 'forgot-email-error' : undefined}
                className="field-input"
              />
              {error ? (
                <p id="forgot-email-error" className="field-error" role="alert">
                  {error}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full"
            >
              {submitting ? 'Sending link...' : 'Send reset link'}
            </button>
          </form>
        )}

        <p className="mt-5 text-sm text-slate-600">
          <Link to="/login" className="font-medium text-brand-800 hover:underline">
            Back to Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
