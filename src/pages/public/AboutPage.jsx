import { Link } from 'react-router-dom';
import { SERVICES_HERO } from '../../utils/heroes';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { COMPANY, FORMERLY } from '../../config/brand';

export default function AboutPage() {
  useDocumentTitle('About Us');
  return (
    <article>
      <PageHero
        title="About us"
        highlight=""
        intro={`${COMPANY} provides personal booking assistance for train, flight and bus journeys. Our team reviews your request and shares a quotation before you decide to pay.`}
        image={SERVICES_HERO}
        imageAlt=""
      />
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12">
        <h2 className="display-title lg:col-span-4">How we help</h2>
        <div className="lg:col-span-7 lg:col-start-6">
          <p className="text-xl leading-relaxed text-slate-700">
            Follow your booking in the customer dashboard, review the fare and service charges, and access your digital ticket when it is issued. Availability depends on successful booking and processing.
          </p>
          <p className="mt-4 text-slate-600">{COMPANY} was called {FORMERLY} until the end of 2026. It is the same team, and your account and bookings are the same too.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className="btn-primary" to="/services">Explore services</Link>
            <Link className="btn-secondary" to="/contact">Contact us</Link>
          </div>
        </div>
      </div>
    </article>
  );
}
