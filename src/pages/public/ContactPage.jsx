import { Link } from 'react-router-dom';
import { HelpCircle, Info, Mail, MapPin, Phone } from 'lucide-react';
import contactHero from '../../assets/contact-hero.webp';
import LoadingState from '../../components/common/LoadingState';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { scrollToElement } from '../../utils/scroll';

const SUPPORT_FAQS = [
  {
    q: 'How do I check my booking or quotation status?',
    a: 'Log in to your customer dashboard and open My Bookings to view real-time status, quotations, and ticket downloads.',
  },
  {
    q: 'When should I contact support for a refund?',
    a: 'If your ticket cannot be booked, our team initiates a refund. We target refund initiation within 1 hour of approval; actual bank credit time depends on your bank or payment provider.',
  },
];

export default function ContactPage() {
  useDocumentTitle('Contact — YatraSetu Travels');
  const { settings, loading, error, retry } = useAgencySettings();

  const phone = settings?.phone?.trim() || '';
  const email = settings?.email?.trim() || '';
  const address = settings?.address?.trim() || '';
  const agencyName = settings?.agencyName?.trim() || 'YatraSetu Travels';
  const hasContactDetails = Boolean(phone || email || address);

  return (
    <div className="bg-[#F5F7FB]">
      <PageHero
        title="How can we"
        highlight=" help you?"
        intro={`Reach out to ${agencyName} for booking assistance, quotation queries, or refund support.`}
        image={contactHero}
        imageAlt="YatraSetu Travels customer support representative"
        action={
          <button type="button" onClick={() => scrollToElement(document.getElementById('contact-details'))} className="btn-glow">
            Contact Support
          </button>
        }
      />

      <section id="contact-details" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {loading ? (
          <LoadingState label="Loading support details..." />
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm font-bold text-red-700">{error}</p>
            <button type="button" onClick={retry} className="mt-3 rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white">
              Retry
            </button>
          </div>
        ) : !hasContactDetails ? (
          <div className="card-surface p-8 text-center">
            <Info className="mx-auto h-8 w-8 text-[#475569]" />
            <p className="mt-3 text-sm font-semibold text-ink">No information available</p>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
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

              {address ? (
                <div className="card-surface p-5">
                  <MapPin className="h-5 w-5 text-action-700" />
                  <div className="mt-3 text-sm font-medium text-slate-600">Agency Address</div>
                  <div className="mt-1 text-sm font-semibold text-ink">{agencyName}</div>
                  <div className="mt-1 text-sm text-[#475569]">{address}</div>
                </div>
              ) : null}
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
                    Go to My Bookings
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
