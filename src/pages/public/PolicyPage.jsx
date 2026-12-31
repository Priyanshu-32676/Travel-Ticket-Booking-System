import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { POLICY_HERO } from '../../utils/heroes';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import NotFoundPage from './NotFoundPage';
import { COMPANY } from '../../config/brand';
import { parsePolicies } from '../../content/parsePolicies';
import drafts from '../../content/site/policies.md?raw';

const POLICY_CONFIG = {
  terms: {
    title: 'Terms and Conditions',
    highlight: 'Conditions',
    intro: `Understand the terms governing your use of ${COMPANY} and our booking assistance services.`,
    field: 'termsText',
  },
  privacy: {
    title: 'Privacy Policy',
    highlight: 'Policy',
    intro: 'Learn how we collect, use and protect your personal information.',
    field: 'privacyText',
  },
  refund: {
    title: 'Refund and Cancellation Policy',
    highlight: 'Cancellation Policy',
    intro: 'Understand refund eligibility, cancellation conditions and processing timelines.',
    field: 'refundText',
  },
};

const DRAFTS = parsePolicies(drafts);
// Shown until the owner saves a final text under Admin > Settings.
function DraftText({ policy }) {
  return (
    <>
      <div role="note" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <p className="font-semibold">Draft, waiting for review by a qualified Indian lawyer</p>
        <p className="mt-1 text-sm">This text describes how we work today. It is not final. Places in [brackets] are still to be filled in.</p>
      </div>
      {policy.sections.map((s, i) => (
        <section key={s.heading} className="pt-7">
          <h2 className="text-xl font-semibold text-ink">{i + 1}. {s.heading}</h2>
          <div className="mt-2 max-w-[70ch] space-y-3 leading-relaxed text-slate-700">
            {s.blocks.map((b, k) => (b.list ? <ul key={k} className="list-disc space-y-1.5 pl-5">{b.list.map((x) => <li key={x}>{x}</li>)}</ul> : <p key={k}>{b.text}</p>))}
          </div>
        </section>
      ))}
      <p className="mt-8 border-t border-slate-200 pt-5 text-sm text-slate-600">Shared rides: <Link to="/ridemate/policies" className="font-semibold text-action-700 underline">RideMate policies</Link>. Your data: <Link to="/delete-account" className="font-semibold text-action-700 underline">Delete your account</Link>.</p>
    </>
  );
}

export default function PolicyPage({ type }) {
  const config = POLICY_CONFIG[type];
  const { settings, loading, error, retry } = useAgencySettings();
  const content = config ? settings?.[config.field] : null;
  const [tocOpen, setTocOpen] = useState(false);

  useDocumentTitle(loading ? 'Loading...' : !config ? 'Page not found' : config.title);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12" aria-busy="true">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="mt-6 space-y-3 card-surface p-6 sm:p-8">
          <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-4/6 animate-pulse rounded bg-slate-200" />
        </div>
      </div>
    );
  }

  if (!config) {
    return <NotFoundPage />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <p className="text-sm font-bold text-red-700">{error}</p>
          <button type="button" onClick={retry} className="mt-3 rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const policyHeroSection = (
    <PageHero
      compact
      title={config.title.replace(config.highlight, '')}
      highlight={config.highlight}
      intro={config.intro}
      image={POLICY_HERO}
      imageAlt={`${COMPANY} legal and policy verification illustration`}
      breadcrumb={
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-slate-300">
          <Link to="/" className="hover:text-white">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Policies</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-semibold text-white">{config.title}</span>
        </nav>
      }
    />
  );

  return (
    <div className="bg-[#F5F7FB]">
      {policyHeroSection}

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setTocOpen((o) => !o)}
              className="flex min-h-[44px] w-full items-center justify-between card-surface px-4 py-3 text-xs font-bold text-ink"
            >
              <span>Policy Navigation</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${tocOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className={`${tocOpen ? 'mt-3 block' : 'hidden'} card-surface p-5 lg:sticky lg:top-24 lg:block`}>
            <h2 className="text-lg font-semibold text-ink">Related Policies</h2>
            <ul className="mt-3 space-y-3 text-sm font-semibold">
              <li><Link to="/terms" className={type === 'terms' ? 'text-action-700' : 'text-[#475569] hover:text-ink'}>Terms and Conditions</Link></li>
              <li><Link to="/privacy" className={type === 'privacy' ? 'text-action-700' : 'text-[#475569] hover:text-ink'}>Privacy Policy</Link></li>
              <li><Link to="/refund-policy" className={type === 'refund' ? 'text-action-700' : 'text-[#475569] hover:text-ink'}>Refund and Cancellation Policy</Link></li>
            </ul>
            <div className="mt-5 border-t border-[#E2E8F0] pt-4">
              <Link to="/contact" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-soft">
                Contact Customer Support
              </Link>
            </div>
          </div>
        </aside>

        <article id="policy-content" className="card-surface p-6 sm:p-8 lg:col-span-8">
          {content?.trim() ? <p className="whitespace-pre-line max-w-[70ch] text-base leading-8 text-slate-700">{content}</p> : <DraftText policy={DRAFTS.find((p) => p.slug === type)} />}
        </article>
      </div>
    </div>
  );
}
