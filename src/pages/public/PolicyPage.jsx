import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import policyHero from '../../assets/policy-hero.webp';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import NotFoundPage from './NotFoundPage';

const POLICY_CONFIG = {
  terms: {
    title: 'Terms and Conditions',
    highlight: 'Conditions',
    intro: 'Understand the terms governing your use of YatraSetu Travels and our booking assistance services.',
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
        <div className="mt-6 space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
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
          <button type="button" onClick={retry} className="mt-3 rounded-xl bg-[#0B1739] px-4 py-2 text-xs font-bold text-white">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const policyHeroSection = (
    <section className="bg-[#0B1739] py-8 text-white sm:py-10">
      <div className="mx-auto grid max-w-7xl items-center gap-6 px-4 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-300">
            <Link to="/" className="hover:text-white">Home</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span>Policies</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-semibold text-[#F97316]">{config.title}</span>
          </nav>
          <span className="mt-3 inline-block rounded-full border border-white/15 bg-[#142650] px-3 py-0.5 text-[11px] font-bold text-[#F97316]">
            Legal &amp; Policies
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {config.title.replace(config.highlight, '')}
            <span className="text-[#F97316]">{config.highlight}</span>
          </h1>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">{config.intro}</p>
        </div>
        <div className="flex justify-center lg:col-span-5 lg:justify-end">
          <img
            src={policyHero}
            alt="YatraSetu Travels legal and policy verification illustration"
            className="max-h-48 w-auto max-w-full object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.4)] lg:max-w-[360px]"
          />
        </div>
      </div>
    </section>
  );

  if (!content) {
    return (
      <div className="bg-[#F5F7FB]">
        {policyHeroSection}
        <div className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
            <h2 className="text-lg font-extrabold text-[#0B1739]">Policy Not Yet Published</h2>
            <p className="mt-2 text-sm text-[#475569]">
              This policy has not been configured yet. Please contact customer support for assistance.
            </p>
            <Link to="/contact" className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#C2410C]">
              Contact Customer Support
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F5F7FB]">
      {policyHeroSection}

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setTocOpen((o) => !o)}
              className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs font-bold text-[#0B1739]"
            >
              <span>Policy Navigation</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${tocOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className={`${tocOpen ? 'mt-3 block' : 'hidden'} rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm lg:sticky lg:top-24 lg:block`}>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1739]">Related Policies</h2>
            <ul className="mt-3 space-y-2 text-xs font-semibold">
              <li><Link to="/terms" className={type === 'terms' ? 'text-[#F97316]' : 'text-[#475569] hover:text-[#0B1739]'}>Terms and Conditions</Link></li>
              <li><Link to="/privacy" className={type === 'privacy' ? 'text-[#F97316]' : 'text-[#475569] hover:text-[#0B1739]'}>Privacy Policy</Link></li>
              <li><Link to="/refund-policy" className={type === 'refund' ? 'text-[#F97316]' : 'text-[#475569] hover:text-[#0B1739]'}>Refund and Cancellation Policy</Link></li>
            </ul>
            <div className="mt-5 border-t border-[#E2E8F0] pt-4">
              <Link to="/contact" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0B1739] px-4 py-2 text-xs font-bold text-white hover:bg-[#142650]">
                Contact Customer Support
              </Link>
            </div>
          </div>
        </aside>

        <article id="policy-content" className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8 lg:col-span-8">
          <p className="whitespace-pre-line text-sm leading-7 text-[#475569]">{content}</p>
        </article>
      </div>
    </div>
  );
}
