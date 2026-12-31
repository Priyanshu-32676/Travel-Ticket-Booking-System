import { Link } from 'react-router-dom';
import { HelpCircle, Info, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { CONTACT_HERO } from '../../utils/heroes';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { scrollToElement } from '../../utils/scroll';
import { COMPANY } from '../../config/brand';

const SUPPORT_FAQS = [
  {
    q: 'How do I check my booking or quotation status?',
    a: 'Log in to your customer dashboard and open My Trips to view real-time status, quotations, and ticket downloads.',
  },
  {
    q: 'When should I contact support for a refund?',
    a: 'If your ticket cannot be booked, our team initiates a refund. We target refund initiation within 1 hour of approval; actual bank credit time depends on your bank or payment provider.',
  },
];

export default function ContactPage() {
  useDocumentTitle('Contact');
  const { settings, loading, error, retry } = useAgencySettings();

  const phone = settings?.phone?.trim() || '';
  const email = settings?.email?.trim() || '';
  const address = settings?.address?.trim() || '';
  const agencyName = settings?.agencyName?.trim() || COMPANY;
  const { whatsapp, hours } = settings?.site ?? {};
  const hasContactDetails = Boolean(phone || email || address);

  return (
    <div className="bg-[#F5F7FB]">
      <PageHero
        title="How can we"
        highlight=" help you?"
        intro={`Reach out to ${agencyName} for booking assistance, quotation queries, or refund support.`}
        image={CONTACT_HERO}
        imageAlt={`${COMPANY} customer support representative`}
        action={
          <button type="button" onClick={() => scrollToElement(document.getElementById('contact-details'))} className="btn-glow">
            Contact Support
          </button>
        }
      />

      <section id="contact-details" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {loading ? (
                <div role="status" className="grid gap-4 sm:grid-cols-2"><span className="sr-only">Loading support details...</span>{[0, 1].map((n) => <span key={n} aria-hidden="true" className="skeleton h-[132px] rounded-2xl" />)}</div>
              ) : error ? <ErrorState title="Contact details did not load" message={error} onRetry={retry} /> : !hasContactDetails ? (
                <EmptyState icon={Info} title="No information available" description="Our contact details are not on this page yet. You can write to us from your booking." />
              ) : (<>
              <div className="grid gap-4 sm:grid-cols-2">
                {phone ? (
                  <div className="card-surface p-5">
                    <Phone className="h-5 w-5 text-action-700" />
                    <div className="mt-3 text-sm font-medium text-slate-600">Phone Support</div>
                    <a href={`tel:${phone.replace(/\s+/g, '')}`} className="mt-1 inline-block text-lg font-semibold text-ink hover:text-action-700">{phone}</a>
                  </div>
                ) : null}
                {email ? (
                  <div className="card-surface p-5">
                    <Mail className="h-5 w-5 text-action-700" />
                    <div className="mt-3 text-sm font-medium text-slate-600">Email Support</div>
                    <a href={`mailto:${email}`} className="mt-1 inline-block break-all text-lg font-semibold text-ink hover:text-action-700">{email}</a>
                  </div>
                ) : null}
              </div>

              {whatsapp || hours ? (
                <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-5">
                  {hours ? <p className="text-sm text-slate-600">Working hours<span className="mt-0.5 block text-base font-semibold text-ink">{hours}</span></p> : <span />}
                  {whatsapp ? <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px]"><MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />Chat on WhatsApp</a> : null}
                </div>
              ) : null}
              {address ? (
                <div className="card-surface p-5">
                  <MapPin className="h-5 w-5 text-action-700" />
                  <div className="mt-3 text-sm font-medium text-slate-600">Agency Address</div>
                  <div className="mt-1 text-sm font-semibold text-ink">{agencyName}</div>
                  <div className="mt-1 text-sm text-[#475569]">{address}</div>
                </div>
              ) : null}
            </>)}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="card-surface p-6">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-action-700" />
                  <h2 className="text-xl font-semibold text-ink">Support Guidance</h2>
                </div>
                <div className="mt-4 space-y-4">
                  {SUPPORT_FAQS.map((item) => (
                    <div key={item.q} className="border-t border-[#E2E8F0] pt-3 first:border-t-0 first:pt-0">
                      <h3 className="text-base font-semibold text-ink">{item.q}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.a}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 border-t border-[#E2E8F0] pt-4">
                  <Link to="/customer/bookings" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-soft">
                    Go to My Trips
                  </Link>
                </div>
              </div>
            </div>
          </div>
      </section>
    </div>
  );
}
