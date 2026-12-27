import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MailCheck } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { resendVerificationEmail } from '../../services/authService';
import { isValidEmail } from '../../utils/validators';

export default function VerifyEmailPage() {
  useDocumentTitle('Verify email');
  const location = useLocation();
  const initialEmail = location.state?.email || '';

  const [email, setEmail] = useState(initialEmail);
  const [resending, setResending] = useState(false);

  async function handleResend(e) {
    e.preventDefault();
    if (!isValidEmail(email)) {
      toast.error('Enter a valid email address to resend the verification link.');
      return;
    }

    setResending(true);
    const { error } = await resendVerificationEmail(email);
    setResending(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success('Verification link sent. Please check your inbox.');
  }

  return (
    <div className="container-page max-w-md py-10 sm:py-12">
      <div className="card-surface p-6 sm:p-8">
        <div className="flex items-center gap-2 text-brand-800">
          <MailCheck className="h-5 w-5" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-slate-900">Verify your email</h1>
        </div>

        <p className="mt-3 text-sm text-slate-600">
          {initialEmail ? (
            <>
              We sent a verification link to{' '}
              <span className="font-medium text-slate-900">{initialEmail}</span>.
              Open the link in your inbox to activate your account before logging in.
            </>
          ) : (
            'Open the verification link sent to your email address to activate your account before logging in.'
          )}
        </p>

        <form onSubmit={handleResend} noValidate className="mt-6 space-y-3">
          <div>
            <label htmlFor="verify-email-input" className="field-label">
              Email address
            </label>
            <input
              id="verify-email-input"
              name="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="field-input"
            />
          </div>
          <button
            type="submit"
            disabled={resending}
            className="btn-secondary w-full"
          >
            {resending ? 'Sending...' : 'Resend verification email'}
          </button>
        </form>

        <div className="mt-5">
          <Link to="/login" className="btn-primary w-full">
            Go to Log in
          </Link>
        </div>
      </div>
    </div>
  );
}
