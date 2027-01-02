import { Link } from 'react-router-dom';
import { Clock, Info, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { CONTACT_HERO } from '../../utils/heroes';
import Questions from '../../components/common/Questions';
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
    q: 'When should I ask about a refund?',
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
    <div>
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

      <section id="contact-details" className="site-page scroll-mt-20">
        {loading ? (
          <div role="status" className="grid gap-4 sm:grid-cols-2"><span className="sr-only">Loading support details...</span>{[0, 1].map((n) => <span key={n} aria-hidden="true" className="skeleton h-[150px]" />)}</div>
        ) : error ? <ErrorState title="Contact details did not load" message={error} onRetry={retry} /> : !hasContactDetails ? (
          <EmptyState icon={Info} title="No information available" description="Our contact details are not on this page yet. You can write to us from your booking." />
        ) : (
          <ul className="v-reach">
            {phone ? <li><a href={`tel:${phone.replace(/\s+/g, '')}`}><span className="v-quick-icon is-sun"><Phone className="h-6 w-6" aria-hidden="true" /></span><span className="v-reach-words"><span>Phone Support</span><b>{phone}</b></span></a></li> : null}
            {whatsapp ? <li><a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer"><span className="v-quick-icon is-leaf"><MessageCircle className="h-6 w-6" aria-hidden="true" /></span><span className="v-reach-words"><span>WhatsApp</span><b>Chat on WhatsApp</b></span></a></li> : null}
            {email ? <li><a href={`mailto:${email}`}><span className="v-quick-icon is-sky"><Mail className="h-6 w-6" aria-hidden="true" /></span><span className="v-reach-words"><span>Email Support</span><b className="break-all">{email}</b></span></a></li> : null}
            {hours ? <li><div><span className="v-quick-icon is-dusk"><Clock className="h-6 w-6" aria-hidden="true" /></span><span className="v-reach-words"><span>Working hours</span><b>{hours}</b></span></div></li> : null}
            {address ? <li><div><span className="v-quick-icon is-dusk"><MapPin className="h-6 w-6" aria-hidden="true" /></span><span className="v-reach-words"><span>Agency Address</span><b>{agencyName}</b><span>{address}</span></span></div></li> : null}
          </ul>
        )}
        <div className="mt-10 grid items-start gap-6 sm:mt-14 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
          <div><h2 className="display-title">Support Guidance</h2><p className="mb-5 mt-4 text-slate-600 sm:text-lg">Most answers are already in your trips.</p><Link to="/customer/bookings" className="btn-secondary px-7">Go to My Trips</Link></div>
          <Questions items={SUPPORT_FAQS} first={0} />
        </div>
      </section>
    </div>
  );
}
