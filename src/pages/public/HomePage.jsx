import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Headphones, IndianRupee, Mail, RefreshCw, Ticket, Zap } from 'lucide-react';
import HomeRidePanel from '../../components/ridemate/HomeRidePanel';
import HomeRides from '../../components/ridemate/HomeRides';
import Questions from '../../components/common/Questions';
import Photo from '../../components/look/Photo';
import Scene from '../../components/look/Scene';
import CampaignBanner from '../../components/offers/CampaignBanner';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import { ServiceCards } from '../../components/common/ServiceTiles';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import { FAQS } from './homeFaqs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { BRAND, COMPANY, TAGLINE_ENGLISH } from '../../config/brand';

const TicketPanel = lazy(() => import('../../components/home/TicketPanel'));
const TRUST_ITEMS = [
  { icon: IndianRupee, tint: 'sun', title: 'Transparent Service Charges', desc: 'You see the fare and our charge before you pay.' },
  { icon: RefreshCw, tint: 'leaf', title: 'Fast Refund Initiation', desc: 'Targeted within 1 hour of approval. When the money arrives depends on your bank.' },
  { icon: Ticket, tint: 'sky', title: 'Digital Ticket Delivery', desc: 'In your trips and by email.' },
  { icon: Headphones, tint: 'dusk', title: 'Personal Booking Assistance', desc: 'People handle your request, not a machine.' },
  { icon: Mail, tint: 'sun', title: 'Automatic Email Updates', desc: 'At every step of the booking.' },
];
const STEPS = [
  ['Send your request', 'Route, date and who travels.'], ['Receive your price', 'We check the seats, the fare and add our service charge.'],
  ['Pay if you agree', 'Nothing is taken before that.'], ['Get your ticket', 'In My trips and by email. It depends on free seats.'],
];
const SOON_RIDEMATE = { id: 'ridemate', icon: Zap, art: 'bike', name: 'RideMate (Coming Soon)', text: 'Community ride-sharing for two-wheelers and four-wheelers is currently under development.' };
const RIDES = { id: 'ride', art: 'car', name: 'Rides' }; // bike and car together

export default function HomePage() {
  useDocumentTitle(`${COMPANY} | Rides and travel`);
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  const { settings } = useAgencySettings();
  const rides = isRideMateEnabled();
  const services = travelServices(settings?.busEnabled, settings?.site);
  const tabs = [...services.filter((t) => t.id !== 'car').map((t) => (t.id === 'bike' ? RIDES : t)), ...(rides ? [] : [SOON_RIDEMATE])];
  const [chosen, setChosen] = useState(null);
  const current = tabs.find((t) => t.id === chosen) ?? tabs[0];
  const ticket = Boolean(current.state?.serviceType); // a request form; the other tabs lead to their own pages

  return (
    <div>
      <Scene art={rides ? 'ride' : 'travel'}>
        <div className="v-hero-words">
          <h1 className="v-h1"><span lang="hi-Latn">Har safar, <span className="v-hot-word">yaari ke saath.</span></span></h1>
          <p className="v-hero-text">{TAGLINE_ENGLISH} {rides ? 'Shared bike and car rides, train and flight tickets.' : 'Personal help for your train and flight tickets.'}</p>
        </div>
      </Scene>

      <section id="booking-panel" aria-label="Plan a journey" className="v-book v-panel">
        <div className="v-book-tabs" role="tablist" aria-label="Travel service">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={current.id === t.id} onClick={() => setChosen(t.id)} className={`v-book-tab ${t.soon ? 'is-soon' : ''}`}>
              <span className="v-service-art"><Photo type={t.art ?? t.id} eager />{t.soon ? <span className="v-soon">Soon</span> : null}</span><span>{t.name}</span>
            </button>
          ))}
        </div>
        <div className="v-book-form">
          {current.id === 'ride' ? <HomeRidePanel /> : ticket ? <Suspense fallback={<div className="h-[290px]" />}><TicketPanel key={current.id} service={current.id} /></Suspense> : (
            <div key={current.id} className="step-in flex h-full flex-col items-start justify-center gap-5 p-3">
              <div><p className="v-show-title">{current.id === 'ridemate' ? `${BRAND} RideMate is Coming Soon` : current.soon ? 'Bus booking is coming soon' : current.title}</p><p className="mt-2 max-w-xl text-slate-600 sm:text-lg">{current.text}</p></div>
              {current.to ? <Link to={current.to} state={current.state} className="btn-primary px-7">{current.action}</Link> : null}
            </div>
          )}
        </div>
      </section>

      {rides ? <HomeRides /> : null}

      <section id={rides ? 'how-tickets-work' : 'how-it-works'} className="home-part">
        <CampaignBanner className="mb-10 sm:mb-14" />
        <h2 className="display-title">{rides ? 'Going further? Tickets too.' : 'Travel your way'}</h2>
        <p className="mb-6 mt-3 max-w-xl text-slate-600 sm:text-lg">Our team finds the ticket, and you always see the price before you pay.</p>
        <ServiceCards ticketsOnly={rides} />
        <ol className="v-four">{STEPS.map(([title, text], i) => <li key={title}><span aria-hidden="true" className="v-step-n">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      <section className="home-part">
        <h2 className="display-title">Why Choose {BRAND}</h2>
        <dl className="v-why-grid">{TRUST_ITEMS.map(({ icon: Icon, title, desc, tint }) => (
          <div key={title}><dt><span className={`v-quick-icon is-${tint}`}><Icon className="h-6 w-6" aria-hidden="true" /></span>{title}</dt><dd>{desc}</dd></div>))}</dl>
      </section>

      {rides ? null : <RideMatePromoBanner />}

      <section id="faq" className="home-part v-faq scroll-mt-20 pb-16">
        <div><h2 className="display-title">Frequently Asked Questions</h2><p className="mt-4 text-slate-600 sm:text-lg">Need something else? <Link to="/contact" className="font-bold text-action-700 underline underline-offset-4">Contact us</Link></p></div>
        <Questions items={FAQS} first={0} />
      </section>
    </div>
  );
}
