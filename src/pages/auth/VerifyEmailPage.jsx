import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, MailCheck, RefreshCw } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { resendVerificationEmail } from '../../services/authService';

function maskEmail(email) {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(4, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

export default function VerifyEmailPage() {
  useDocumentTitle('Check Your Inbox — YatraSetu Travels');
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
      description="Verify your email address to activate your YatraSetu Travels account."
    >
      <div className="mx-auto w-full max-w-md text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-[#F97316]">
          <MailCheck className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Check your inbox</h1>
        <p className="mt-2 text-sm text-[#64748B]">
          {masked ? (
            <>We&apos;ve sent a verification link to <strong className="text-[#0B1739]">{masked}</strong>.</>
          ) : (
            'To verify your email, open the verification link from your registration email.'
          )}
        </p>
        <p className="mt-2 text-xs text-[#64748B]">
          If you don&apos;t see it within a minute, please check your spam or junk folder.
        </p>

        {statusMsg ? (
          <div className="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#12B76A]">
            {statusMsg}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-[#DC2626]">
            {error}
          </div>
        ) : null}

        {email ? (
          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#0B1739] text-xs font-bold text-[#0B1739] hover:bg-slate-50 disabled:opacity-50"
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
          className="mt-3 inline-flex h-12 w-full items-center justify-center rounded-xl bg-[#F97316] text-sm font-bold text-white hover:bg-[#C2410C]"
        >
          Back to Login
        </Link>
      </div>
    </AuthLayout>
  );
}
