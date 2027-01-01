import { Link } from 'react-router-dom';
import { HERO, HERO_AVIF } from '../../utils/rideHero';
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
        intro={`${COMPANY} is for the way you go every day. Members share bike and car rides, and our team helps with train and flight tickets.`}
        image={{ src: HERO.src, avif: HERO_AVIF }}
        imageAlt=""
      />
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:px-6 sm:py-16 lg:grid-cols-12">
        <h2 className="display-title lg:col-span-4">How we help</h2>
        <div className="lg:col-span-7 lg:col-start-6">
          <p className="leading-relaxed sm:text-lg text-slate-700">
            With RideMate, people on the same way share a bike or a car, to college, to work or to another city. The driver pays a part of the cost too, and nobody drives for profit.
          </p>
          <p className="mt-4 leading-relaxed sm:text-lg text-slate-700">
            For train and flight tickets, tell us where and when. We send you the fare and our service charge, and you decide. The ticket then waits in My trips. Whether we get it depends on free seats.
          </p>
          <p className="mt-4 text-slate-600">{COMPANY} was called {FORMERLY} until the end of 2026. It is the same team, and your account and bookings are the same too.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className="btn-primary" to="/ridemate">Shared rides</Link>
            <Link className="btn-secondary" to="/services">Tickets</Link>
            <Link className="btn-secondary" to="/contact">Contact us</Link>
          </div>
        </div>
      </div>
    </article>
  );
}
