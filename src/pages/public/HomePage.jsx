import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, Headphones, IndianRupee, Mail, RefreshCw, Ticket, Zap } from 'lucide-react';
import HomeRidePanel from '../../components/ridemate/HomeRidePanel';
import HomeRides from '../../components/ridemate/HomeRides';
import { HERO, HERO_AVIF } from '../../utils/rideHero';
import travelHero from '../../assets/travel-hero.webp';
import travelHeroSmall from '../../assets/travel-hero-small.webp';
import heroPhone from '../../assets/travel-hero-phone.webp';
import heroAvif from '../../assets/travel-hero.avif';
import heroSmallAvif from '../../assets/travel-hero-small.avif';
import Vehicle from '../../components/art/Vehicles';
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
  { icon: IndianRupee, title: 'Transparent Service Charges', desc: 'You see the fare and our charge before you pay.' },
  { icon: RefreshCw, title: 'Fast Refund Initiation', desc: 'Targeted within 1 hour of approval. When the money arrives depends on your bank.' },
  { icon: Ticket, title: 'Digital Ticket Delivery', desc: 'In your trips and by email.' },
  { icon: Headphones, title: 'Personal Booking Assistance', desc: 'People handle your request, not a machine.' },
  { icon: Mail, title: 'Automatic Email Updates', desc: 'At every step of the booking.' },
];
const STEPS = [
  ['Send your request', 'Route, date and who travels.'], ['Receive your price', 'We check the seats, the fare and add our service charge.'],
  ['Pay if you agree', 'Nothing is taken before that.'], ['Get your ticket', 'In My trips and by email. It depends on free seats.'],
];
const SOON_RIDEMATE = { id: 'ridemate', icon: Zap, art: 'bike', name: 'RideMate (Coming Soon)', text: 'Community ride-sharing for two-wheelers and four-wheelers is currently under development.' };
const RIDES = { id: 'ride', art: 'car', name: 'Rides' }; // bike and car together
const SIZES = '(min-width: 1024px) 560px, 200px'; // small on purpose: enough for the sharp screen of a phone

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
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div>
      <section className="home-hero on-dark">
        <div className="relative mx-auto grid max-w-6xl items-center px-4 pt-6 sm:px-6 sm:pt-10 lg:grid-cols-2 lg:gap-8">
          <div>
            <h1 className="text-[30px] font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[58px]"><span lang="hi-Latn">Har safar, <span className="text-glow lg:block">yaari ke saath.</span></span></h1>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-slate-300 sm:mt-4 sm:text-lg">{TAGLINE_ENGLISH} {rides ? 'Shared bike and car rides, train and flight tickets.' : 'Personal help for your train and flight tickets.'}</p>
          </div>
          {rides ? (
            <picture><source type="image/avif" srcSet={HERO_AVIF} sizes={SIZES} /><img {...HERO} sizes={SIZES} width="1120" height="747" alt="A motorcycle and a car on a shared journey" {...{ fetchpriority: 'high' }} className="mx-auto -mb-1 mt-1 h-auto w-[230px] sm:w-[360px] lg:w-full lg:max-w-[520px]" /></picture>
          ) : (
            <picture><source type="image/avif" srcSet={`${heroSmallAvif} 800w, ${heroAvif} 1200w`} sizes={SIZES} /><img src={travelHero} srcSet={`${heroPhone} 560w, ${travelHeroSmall} 800w, ${travelHero} 1200w`} sizes={SIZES} {...{ fetchpriority: 'high' }} alt={`${COMPANY} train, flight and bus booking assistance`} width={1200} height={649} className="mx-auto mt-2 h-auto w-[250px] sm:w-[360px] lg:w-full" /></picture>
          )}
        </div>
      </section>

      <section id="booking-panel" aria-label="Plan a journey" className="relative mx-auto -mt-20 max-w-4xl scroll-mt-20 px-3 sm:px-6 lg:-mt-24">
        <div className="rounded-3xl bg-white p-3.5 shadow-lift sm:p-6">
          <div className="home-tabs" role="tablist" aria-label="Travel service">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={current.id === t.id} onClick={() => setChosen(t.id)} className="home-tab press">
                <span className="grid h-8 place-items-center sm:h-10"><Vehicle type={t.art ?? t.id} className="h-auto max-h-full w-11 sm:w-14" /></span><span>{t.name}</span>{t.soon ? <span className="service-soon !-top-1 !right-1">Soon</span> : null}
              </button>
            ))}
          </div>
          <div className="mt-4">
            {current.id === 'ride' ? <HomeRidePanel /> : ticket ? <Suspense fallback={<div className="h-[290px]" />}><TicketPanel key={current.id} service={current.id} /></Suspense> : (
              <div key={current.id} className="step-in flex flex-col gap-4 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-xl font-extrabold text-ink">{current.id === 'ridemate' ? `${BRAND} RideMate is Coming Soon` : current.soon ? 'Bus booking is coming soon' : current.title}</p><p className="mt-1 max-w-xl text-slate-600">{current.text}</p></div>
                {current.to ? <Link to={current.to} state={current.state} className="btn-primary shrink-0">{current.action}</Link> : null}
              </div>
            )}
          </div>
        </div>
      </section>

      {rides ? <HomeRides /> : null}

      <section id={rides ? 'how-tickets-work' : 'how-it-works'} className="home-part">
        <CampaignBanner className="mb-8" />
        <h2 className="display-title">{rides ? 'Going further? Tickets too.' : 'Travel your way'}</h2>
        <p className="mb-5 mt-1.5 max-w-xl text-slate-600 sm:text-lg">Our team finds the ticket, and you always see the price before you pay.</p>
        <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-14">
          {rides ? (
            <ul className="list-card">{services.filter((s) => s.id !== 'bike' && s.id !== 'car').map((s) => (
              <li key={s.id}><Link to={s.to} state={s.state} className="service press flex min-h-[84px] items-center gap-4 px-4 py-3 hover:bg-slate-50">
                <span className="grid w-[72px] shrink-0 place-items-center"><Vehicle type={s.id} className={`go-${s.id} h-auto w-full`} /></span>
                <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 font-bold text-ink">{s.title}{s.soon ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Coming soon</span> : null}</span><span className="block text-sm text-slate-600">{s.text}</span><span className="sr-only">{s.action}</span></span>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" /></Link></li>))}</ul>
          ) : <ServiceCards />}
          <ol className="grid grid-cols-2 gap-x-5 gap-y-5">{STEPS.map(([title, text], i) => <li key={title}><span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-orange-100 text-sm font-extrabold text-action-700">{i + 1}</span><h3 className="mt-2 font-bold text-ink">{title}</h3><p className="text-sm leading-relaxed text-slate-600">{text}</p></li>)}</ol>
        </div>
      </section>

      <section className="home-part">
        <h2 className="display-title">Why Choose {BRAND}</h2>
        <dl className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{TRUST_ITEMS.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="relative pl-[34px]"><dt className="font-bold text-ink"><Icon className="absolute left-0 top-0.5 h-5 w-5 text-action-700" aria-hidden="true" />{title}</dt><dd className="text-sm leading-relaxed text-slate-600">{desc}</dd></div>))}</dl>
      </section>

      {rides ? null : <RideMatePromoBanner />}

      <section id="faq" className="home-part scroll-mt-20 pb-14">
        <h2 className="display-title">Frequently Asked Questions</h2>
        <div className="list-card mt-5">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q}>
                <button type="button" aria-expanded={open} onClick={() => setOpenFaq(open ? -1 : idx)} className="flex min-h-[56px] w-full items-center justify-between gap-4 px-4 py-3 text-left font-semibold text-ink hover:bg-slate-50 sm:px-5"><span>{item.q}</span><ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
                {open ? <p className="step-in max-w-3xl px-4 pb-5 leading-relaxed text-slate-600 sm:px-5">{item.a}</p> : null}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-slate-600">Need something else? <Link to="/contact" className="font-bold text-action-700 underline underline-offset-4 hover:text-action-800">Contact us</Link></p>
      </section>
    </div>
  );
}
