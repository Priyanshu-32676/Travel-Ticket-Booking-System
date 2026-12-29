import { Link } from 'react-router-dom';
import { HelpCircle, Info, Mail, MapPin, Phone } from 'lucide-react';
import contactHero from '../../assets/contact-hero.webp';
import LoadingState from '../../components/common/LoadingState';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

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
      <section className="bg-[#0B1739] py-12 text-white sm:py-14">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <span className="inline-block rounded-full border border-white/15 bg-[#142650] px-3.5 py-1 text-xs font-bold text-[#F97316]">
              Customer Support
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
              How can we
              <span className="block text-[#F97316]">help you?</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm text-slate-300">
              Reach out to {agencyName} for booking assistance, quotation queries, or refund support.
            </p>
            <button
              type="button"
              onClick={() => document.getElementById('contact-details')?.scrollIntoView({ behavior: 'smooth' })}
              className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#C2410C]"
            >
              Contact Support
            </button>
          </div>
          <div className="flex justify-center lg:col-span-6 lg:justify-end">
            <img
              src={contactHero}
              alt="YatraSetu Travels customer support representative"
              className="max-h-72 w-auto max-w-full object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.45)] lg:max-w-[480px]"
            />
          </div>
        </div>
      </section>

      <section id="contact-details" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {loading ? (
          <LoadingState label="Loading support details..." />
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm font-bold text-red-700">{error}</p>
            <button type="button" onClick={retry} className="mt-3 rounded-xl bg-[#0B1739] px-4 py-2 text-xs font-bold text-white">
              Retry
            </button>
          </div>
        ) : !hasContactDetails ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
            <Info className="mx-auto h-8 w-8 text-[#475569]" />
            <p className="mt-3 text-sm font-semibold text-[#0B1739]">No information available</p>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                {phone ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                    <Phone className="h-5 w-5 text-[#F97316]" />
                    <div className="mt-3 text-xs font-bold uppercase text-[#475569]">Phone Support</div>
                    <a href={`tel:${phone.replace(/\s+/g, '')}`} className="mt-1 inline-block text-sm font-extrabold text-[#0B1739] hover:text-[#F97316]">{phone}</a>
                  </div>
                ) : null}
                {email ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                    <Mail className="h-5 w-5 text-[#F97316]" />
                    <div className="mt-3 text-xs font-bold uppercase text-[#475569]">Email Support</div>
                    <a href={`mailto:${email}`} className="mt-1 inline-block break-all text-sm font-extrabold text-[#0B1739] hover:text-[#F97316]">{email}</a>
                  </div>
                ) : null}
              </div>

              {address ? (
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                  <MapPin className="h-5 w-5 text-[#F97316]" />
                  <div className="mt-3 text-xs font-bold uppercase text-[#475569]">Agency Address</div>
                  <div className="mt-1 text-sm font-semibold text-[#0B1739]">{agencyName}</div>
                  <div className="mt-1 text-sm text-[#475569]">{address}</div>
                </div>
              ) : null}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-[#F97316]" />
                  <h2 className="text-base font-extrabold text-[#0B1739]">Support Guidance</h2>
                </div>
                <div className="mt-4 space-y-4">
                  {SUPPORT_FAQS.map((item) => (
                    <div key={item.q} className="border-t border-[#E2E8F0] pt-3 first:border-t-0 first:pt-0">
                      <h3 className="text-xs font-bold text-[#0B1739]">{item.q}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.a}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 border-t border-[#E2E8F0] pt-4">
                  <Link to="/customer/bookings" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0B1739] px-4 py-2 text-xs font-bold text-white hover:bg-[#142650]">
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
