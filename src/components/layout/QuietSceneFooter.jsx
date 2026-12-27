import { Link } from 'react-router-dom';
import { useAgencySettings } from '../../hooks/useAgencySettings';

export default function QuietSceneFooter({ tone = 'light' }) {
  const { settings } = useAgencySettings();
  const hasTerms = Boolean(settings?.termsText);
  const hasPrivacy = Boolean(settings?.privacyText);
  const hasRefund = Boolean(settings?.refundText);
  const hasAnyPolicy = hasTerms || hasPrivacy || hasRefund;

  const textClass =
    tone === 'light' ? 'text-white/80' : 'text-slate-700';
  const linkClass =
    tone === 'light'
      ? 'hover:text-white transition-colors'
      : 'hover:text-slate-900 transition-colors';

  return (
    <div
      className={`container-page relative z-10 flex flex-wrap items-center justify-between gap-3 py-3 text-xs ${textClass}`}
    >
      <span>Tatkal &amp; Normal Ticket Booking</span>

      {hasAnyPolicy ? (
        <div className="flex flex-wrap items-center gap-4">
          {hasTerms ? (
            <Link to="/terms" className={linkClass}>
              Terms
            </Link>
          ) : null}
          {hasPrivacy ? (
            <Link to="/privacy" className={linkClass}>
              Privacy
            </Link>
          ) : null}
          {hasRefund ? (
            <Link to="/refund-and-cancellation" className={linkClass}>
              Refund
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
