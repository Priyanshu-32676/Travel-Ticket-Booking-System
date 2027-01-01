import { Link } from 'react-router-dom';
import { ChevronRight, Clock, HelpCircle, Info, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { CONTACT_HERO } from '../../utils/heroes';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { scrollToElement } from '../../utils/scroll';
import { COMPANY } from '../../config/brand';

const ROW = 'flex min-h-[72px] items-center gap-4 px-4 py-3 sm:px-5', ICON = 'h-6 w-6 shrink-0 text-action-700', SMALL = 'block text-[13px] text-slate-600';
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
    <div className="bg-[#F7F8FA]">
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

      <section id="contact-details" className="mx-auto max-w-6xl px-4 py-7 sm:py-12 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {loading ? (
                <div role="status" className="grid gap-4 sm:grid-cols-2"><span className="sr-only">Loading support details...</span>{[0, 1].map((n) => <span key={n} aria-hidden="true" className="skeleton h-[132px] rounded-2xl" />)}</div>
              ) : error ? <ErrorState title="Contact details did not load" message={error} onRetry={retry} /> : !hasContactDetails ? (
                <EmptyState icon={Info} title="No information available" description="Our contact details are not on this page yet. You can write to us from your booking." />
              ) : (
              <ul className="list-card">
                {phone ? <li><a href={`tel:${phone.replace(/\s+/g, '')}`} className={ROW}><Phone className={ICON} aria-hidden="true" /><span className="min-w-0 flex-1"><span className={SMALL}>Phone Support</span><span className="block text-lg font-bold text-ink">{phone}</span></span><ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" /></a></li> : null}
                {whatsapp ? <li><a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={ROW}><MessageCircle className={`${ICON} !text-emerald-700`} aria-hidden="true" /><span className="min-w-0 flex-1"><span className={SMALL}>WhatsApp</span><span className="block font-bold text-ink">Chat on WhatsApp</span></span><ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" /></a></li> : null}
                {email ? <li><a href={`mailto:${email}`} className={ROW}><Mail className={ICON} aria-hidden="true" /><span className="min-w-0 flex-1"><span className={SMALL}>Email Support</span><span className="block break-all font-bold text-ink">{email}</span></span><ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" /></a></li> : null}
                {hours ? <li className={ROW}><Clock className={ICON} aria-hidden="true" /><span><span className={SMALL}>Working hours</span><span className="block font-bold text-ink">{hours}</span></span></li> : null}
                {address ? <li className={ROW}><MapPin className={ICON} aria-hidden="true" /><span className="min-w-0"><span className={SMALL}>Agency Address</span><span className="block font-bold text-ink">{agencyName}</span><span className="block text-sm text-slate-600">{address}</span></span></li> : null}
              </ul>
            )}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="card-surface p-6">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-action-700" />
                  <h2 className="text-xl font-semibold text-ink">Support Guidance</h2>
                </div>
                <div className="mt-4 space-y-4">
                  {SUPPORT_FAQS.map((item) => (
                    <div key={item.q} className="border-t border-[#E4E7EC] pt-3 first:border-t-0 first:pt-0">
                      <h3 className="text-base font-semibold text-ink">{item.q}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.a}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-5 border-t border-[#E4E7EC] pt-4">
                  <Link to="/customer/bookings" className="btn-secondary w-full">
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
