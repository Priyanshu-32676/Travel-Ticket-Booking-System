import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, MailCheck, RefreshCw } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { resendVerificationEmail } from '../../services/authService';
import { COMPANY } from '../../config/brand';

function maskEmail(email) {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(4, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

export default function VerifyEmailPage() {
  useDocumentTitle('Check Your Inbox');
  const location = useLocation();
  const email = location.state?.email || '';
  const masked = maskEmail(email);

  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleResend() {
    if (!email || cooldown > 0 || resending) return;
    setError('');
    setStatusMsg('');
    setResending(true);
    const { error: resendErr } = await resendVerificationEmail(email);
    setResending(false);
    if (resendErr) {
      setError(resendErr);
      return;
    }
    setStatusMsg('Verification email resent. Please check your inbox.');
    setCooldown(60);
  }

  return (
    <AuthLayout
      headlineStart="Almost"
      headlineHighlight="there."
      description={`Verify your email address to activate your ${COMPANY} account.`}
    >
      <div className="mx-auto w-full max-w-md text-center">
        <div className="icon-tile mx-auto !h-16 !w-16">
          <MailCheck className="h-7 w-7" />
        </div>
        <h1 className="mt-4 v-form-title">Check your inbox</h1>
        <p className="mt-2 text-sm text-slate-600">
          {masked ? (
            <>We&apos;ve sent a verification link to <strong className="text-ink">{masked}</strong>.</>
          ) : (
            'To verify your email, open the verification link from your registration email.'
          )}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          If you don&apos;t see it within a minute, please check your spam or junk folder.
        </p>

        {statusMsg ? (
          <div className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            {statusMsg}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        ) : null}

        {email ? (
          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="btn-secondary mt-5 w-full disabled:opacity-60"
          >
            {resending ? (
              <><Loader2 className="h-4 w-4 animate-spin" /> Resending...</>
            ) : cooldown > 0 ? (
              `Resend verification email (${cooldown}s)`
            ) : (
              <><RefreshCw className="h-4 w-4" /> Resend verification email</>
            )}
          </button>
        ) : null}

        <Link
          to="/login"
          className="mt-3 btn-primary min-h-[54px] w-full text-base"
        >
          Back to Login
        </Link>
      </div>
    </AuthLayout>
  );
}
