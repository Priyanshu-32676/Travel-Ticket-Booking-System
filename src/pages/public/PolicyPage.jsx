import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import NotFoundPage from './NotFoundPage';

const POLICY_CONFIG = {
  terms: {
    title: 'Terms and Conditions',
    field: 'termsText',
  },
  privacy: {
    title: 'Privacy Policy',
    field: 'privacyText',
  },
  refund: {
    title: 'Refund and Cancellation Policy',
    field: 'refundText',
  },
};

export default function PolicyPage({ type }) {
  const config = POLICY_CONFIG[type];
  const { settings, loading } = useAgencySettings();
  const content = config ? settings?.[config.field] : null;

  useDocumentTitle(loading ? 'Loading...' : content ? config.title : 'Page not found');

  if (loading) {
    return (
      <div className="container-page max-w-4xl py-10 sm:py-12" aria-busy="true">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="card-surface mt-6 space-y-3 p-6 sm:p-8">
          <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-4/6 animate-pulse rounded bg-slate-200" />
        </div>
      </div>
    );
  }

  // Publish each policy page only once owner-approved text exists.
  if (!config || !content) {
    return <NotFoundPage />;
  }

  return (
    <div className="container-page max-w-4xl py-10 sm:py-12">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
        {config.title}
      </h1>
      <div className="card-surface mt-6 p-6 sm:p-8">
        <p className="whitespace-pre-line text-sm leading-6 text-slate-700">
          {content}
        </p>
      </div>
    </div>
  );
}
