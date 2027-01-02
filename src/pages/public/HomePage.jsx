import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Zap } from 'lucide-react';
import HomeRidePanel from '../../components/ridemate/HomeRidePanel';
import HomeHero from '../../components/home/HomeHero';
import ServiceTiles from '../../components/home/ServiceTiles';
import HowItWorks from '../../components/home/HowItWorks';
import JourneyShow from '../../components/home/JourneyShow';
import WhyUs from '../../components/home/WhyUs';
import SafeRides from '../../components/home/SafeRides';
import AlongTheWay from '../../components/home/AlongTheWay';
import JoinBand from '../../components/home/JoinBand';
import Questions from '../../components/common/Questions';
import Photo from '../../components/look/Photo';
import CampaignBanner from '../../components/offers/CampaignBanner';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import { FAQS } from './homeFaqs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { BRAND, COMPANY } from '../../config/brand';

const TicketPanel = lazy(() => import('../../components/home/TicketPanel'));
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
    <div className="hm">
      <HomeHero rides={rides}>
        <h1><span lang="hi-Latn">Har safar, <span className="hm-hot">yaari ke saath.</span></span></h1>
        <p>{rides ? 'Share a bike or a car with someone going your way. For longer trips, we help you get a train or flight ticket.' : 'Personal help for your train and flight tickets.'}</p>
      </HomeHero>

      <section id="booking-panel" aria-label="Plan a journey" className="hm-book">
        <div className="hm-book-tabs" role="tablist" aria-label="Travel service">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={current.id === t.id} onClick={() => setChosen(t.id)} className={t.soon ? 'is-soon' : undefined}>
              <span className="hm-book-art"><Photo type={t.art ?? t.id} eager /></span><span>{t.name}</span>{t.soon ? <em>Soon</em> : null}
            </button>
          ))}
        </div>
        <div className="hm-book-form">
          {current.id === 'ride' ? <HomeRidePanel /> : ticket ? <Suspense fallback={<div className="h-[290px] lg:h-[150px]" />}><TicketPanel key={current.id} service={current.id} /></Suspense> : (
            <div key={current.id} className="step-in flex flex-col items-start justify-between gap-5 p-2 lg:flex-row lg:items-center">
              <div><p className="v-show-title">{current.id === 'ridemate' ? `${BRAND} RideMate is Coming Soon` : current.soon ? 'Bus booking is coming soon' : current.title}</p><p className="mt-2 max-w-xl text-slate-600 sm:text-lg">{current.text}</p></div>
              {current.to ? <Link to={current.to} state={current.state} className="btn-primary min-h-[54px] shrink-0 px-8 max-sm:w-full">{current.action}</Link> : null}
            </div>
          )}
        </div>
      </section>

      <section className="home-part">
        <div className="hm-head">
          <h2 className="display-title">{rides ? 'Five ways to go. One place to start.' : 'Travel your way'}</h2>
          <p>{rides ? 'A seat on a friend’s bike in the morning, a train home for the holidays.' : 'Our team finds the ticket, and you always see the price before you pay.'}</p>
        </div>
        <ServiceTiles />
        <CampaignBanner className="mt-5" />
      </section>

      <HowItWorks rides={rides} />
      {rides ? <JourneyShow /> : null}
      <WhyUs />
      {rides ? <SafeRides /> : <RideMatePromoBanner />}
      <AlongTheWay />

      <section id="faq" className="home-part v-faq scroll-mt-20">
        <div><h2 className="display-title">Frequently Asked Questions</h2><p className="mt-4 text-slate-600 sm:text-lg">Need something else? <Link to="/contact" className="font-bold text-action-700 underline underline-offset-4">Contact us</Link></p></div>
        <Questions items={FAQS} first={0} />
      </section>
      <JoinBand rides={rides} />
    </div>
  );
}
