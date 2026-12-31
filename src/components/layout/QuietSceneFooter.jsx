import { Link } from 'react-router-dom';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { COMPANY } from '../../config/brand';

export default function QuietSceneFooter() {
  const { settings } = useAgencySettings();
  const hasTerms = Boolean(settings?.termsText);
  const hasPrivacy = Boolean(settings?.privacyText);
  const hasRefund = Boolean(settings?.refundText);
  const hasAnyPolicy = hasTerms || hasPrivacy || hasRefund;
  const year = new Date().getFullYear();

  return (
    <footer className="relative z-10 shrink-0 bg-brand-900 py-3 text-white">
      <div className="container-page flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium">
            &copy; {year} {COMPANY}. All rights reserved.
          </span>
          <span className="text-brand-200">
            Developed by Kumar Priyanshu and Ashu Kumar
          </span>
        </div>

        {hasAnyPolicy ? (
          <div className="flex flex-wrap items-center gap-4 text-brand-100">
            {hasTerms ? (
              <Link to="/terms" className="transition-colors hover:text-white">
                Terms
              </Link>
            ) : null}
            {hasPrivacy ? (
              <Link to="/privacy" className="transition-colors hover:text-white">
                Privacy
              </Link>
            ) : null}
            {hasRefund ? (
              <Link
                to="/refund-and-cancellation"
                className="transition-colors hover:text-white"
              >
                Refund
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </footer>
  );
}
