import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Car,
  ChevronDown,
  CreditCard,
  FileCheck2,
  FileText,
  Headphones,
  IndianRupee,
  Mail,
  Minus,
  Plus,
  RefreshCw,
  Ticket,
  Zap,
} from 'lucide-react';
import HomeRidePanel from '../../components/ridemate/HomeRidePanel';
import HomeRides from '../../components/ridemate/HomeRides';
import { HERO, HERO_AVIF, HERO_SIZES } from '../../utils/rideHero';
import travelHero from '../../assets/travel-hero.webp';
import travelHeroSmall from '../../assets/travel-hero-small.webp';
import heroPhone from '../../assets/travel-hero-phone.webp';
import heroAvif from '../../assets/travel-hero.avif';
import heroSmallAvif from '../../assets/travel-hero-small.avif';
import SetuBridge from '../../components/layout/SetuBridge';
import CampaignBanner from '../../components/offers/CampaignBanner';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import Reveal from '../../components/common/Reveal';
import { ServiceCards } from '../../components/common/ServiceTiles';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import { FAQS } from './homeFaqs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getTodayIST } from '../../utils/istDate';
import { BRAND, COMPANY, TAGLINE_ENGLISH } from '../../config/brand';

const TRUST_ITEMS = [
  { icon: RefreshCw, title: 'Fast Refund Initiation', desc: 'Targeted within 1 hour of approval. Actual credit time depends on your bank or payment provider.' },
  { icon: IndianRupee, title: 'Transparent Service Charges', desc: 'Clear fare and service charge breakdown before you pay.' },
  { icon: Ticket, title: 'Digital Ticket Delivery', desc: 'Download confirmed tickets from your dashboard or email.' },
  { icon: Headphones, title: 'Personal Booking Assistance', desc: 'Dedicated team handling your travel requests.' },
  { icon: Mail, title: 'Automatic Email Updates', desc: 'Instant notifications at every booking stage.' },
];

const STEPS = [
  { step: '01', icon: FileText, title: 'Submit Your Request', desc: 'Share your journey and passenger details.' },
  { step: '02', icon: FileCheck2, title: 'Receive Your Quotation', desc: 'Our team reviews your request and shares the applicable fare and service charges.' },
  { step: '03', icon: CreditCard, title: 'Complete Your Payment', desc: 'Review your quotation and complete payment.' },
  { step: '04', icon: Ticket, title: 'Receive Your Ticket', desc: 'Once successfully booked, receive your digital ticket through your dashboard and email. Confirmation depends on availability and successful processing.' },
];

const ROUTE_INPUT = 'mt-1 h-14 w-full border-0 border-b-2 border-slate-300 bg-transparent px-0 font-display text-xl font-semibold text-ink placeholder:font-sans placeholder:text-lg placeholder:font-normal placeholder:text-slate-500 focus:border-ink focus:outline-none focus:ring-0 sm:text-2xl';

const SOON_RIDEMATE = { id: 'ridemate', icon: Zap, name: 'RideMate (Coming Soon)', text: 'Community ride-sharing for two-wheelers and four-wheelers is currently under development.' };

const RIDES = { id: 'ride', icon: Car, name: 'Rides' }; // bike and car together
const HERO_WIDTH = '(min-width: 1024px) 620px, 260px'; // small on purpose: enough for the sharp screen of a phone

function scrollToId(id) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth' });
}

export default function HomePage() {
  useDocumentTitle(`${COMPANY} | Rides and travel`);
  const navigate = useNavigate();
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView?.({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  const todayStr = getTodayIST();
  const { settings } = useAgencySettings();
  const rides = isRideMateEnabled();
  const tabs = [...travelServices(settings?.busEnabled, settings?.site).filter((t) => t.id !== 'car').map((t) => (t.id === 'bike' ? RIDES : t)), ...(rides ? [] : [SOON_RIDEMATE])];
  const [chosen, setServiceTab] = useState(null);
  const serviceTab = chosen ?? tabs[0].id;
  const current = tabs.find((t) => t.id === serviceTab) ?? tabs[0];
  const ticket = Boolean(current.state?.serviceType); // a request form; the other tabs lead to their own pages
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [travelDate, setTravelDate] = useState(todayStr);
  const [passengers, setPassengers] = useState(1);
  const [formError, setFormError] = useState('');
  const [openFaq, setOpenFaq] = useState(0);

  function handleStartBooking(e) {
    e.preventDefault();
    setFormError('');
    if (!ticket) return;
    if (!origin.trim() || !destination.trim()) {
      setFormError('Please enter both origin and destination.');
      return;
    }
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setFormError('Origin and destination cannot be identical.');
      return;
    }
    if (travelDate < todayStr) {
      setFormError('Journey date cannot be in the past.');
      return;
    }
    navigate('/customer/bookings/new', {
      state: {
        serviceType: serviceTab,
        bookingType: 'normal',
        origin: origin.trim(),
        destination: destination.trim(),
        travelDate,
        passengers,
      },
    });
  }

  return (
    <div>
      <section className="on-dark relative overflow-hidden bg-ink pb-32 text-white sm:pb-36">
        <SetuBridge />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 pt-10 sm:px-6 sm:pt-14 lg:grid-cols-12 lg:gap-4">
          <div className="lg:col-span-6">
            <h1 className="text-[2.6rem] max-[380px]:text-[2.3rem] font-bold leading-[1.02] sm:text-6xl lg:text-5xl xl:text-[4.25rem]">
              <span lang="hi-Latn">Har safar, <span className="block text-glow">yaari ke saath.</span></span>
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-300">
              {TAGLINE_ENGLISH} {rides ? 'Share a bike or car with people going your way, to college, to work or to another city. Train and flight tickets too.' : 'Personal help for your train and flight tickets.'}
            </p>
            <div className="mt-8 flex flex-wrap gap-3" data-nosnippet>
              <button type="button" onClick={() => { setServiceTab(null); scrollToId('booking-panel'); }} className="btn-glow">
                {rides ? 'Find a ride' : 'Start Booking'}
              </button>
              {rides ? <Link to="/customer/ridemate/offer" className="btn-ghost-dark">Offer a ride</Link> : (
                <button type="button" onClick={() => scrollToId('how-it-works')} className="btn-ghost-dark">
                  How It Works
                </button>
              )}
            </div>
          </div>
          <div className="lg:col-span-6">
            {rides ? (
              <picture><source type="image/avif" srcSet={HERO_AVIF} sizes={HERO_SIZES} /><img {...HERO} width="1120" height="747" alt="A motorcycle and a car on a shared journey" {...{ fetchpriority: 'high' }} className="mx-auto h-auto w-full max-w-[600px]" /></picture>
            ) : (
              <picture>
                <source type="image/avif" srcSet={`${heroSmallAvif} 800w, ${heroAvif} 1200w`} sizes={HERO_WIDTH} />
                <img
                  src={travelHero}
                  srcSet={`${heroPhone} 560w, ${travelHeroSmall} 800w, ${travelHero} 1200w`}
                  sizes={HERO_WIDTH}
                  {...{ fetchpriority: 'high' }}
                  alt={`${COMPANY} train, flight and bus booking assistance`}
                  width={1200}
                  height={649}
                  className="mx-auto h-auto w-full max-w-[760px]"
                />
              </picture>
            )}
          </div>
        </div>
      </section>

      <section id="booking-panel" aria-label="Plan a journey" className="relative mx-auto -mt-16 max-w-6xl scroll-mt-24 px-4 sm:px-6">
        {/* The fields name their form, because the ride search in the same box is a form of its own. */}
        <form id="ticket-form" onSubmit={handleStartBooking} />
        <div className={ticket ? 'pass' : 'rounded-2xl bg-white shadow-lift'}>
          <div className="min-w-0 p-4 sm:p-7">
            <div className="service-tabs mb-5 border-b border-slate-200" role="tablist" aria-label="Travel service">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = serviceTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setServiceTab(t.id); setFormError(''); }}
                  className={`service service-tab ${active ? 'text-ink' : 'text-slate-600 hover:text-ink'}`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'text-action-700' : ''} go-${t.id}`} aria-hidden="true" />
                  {t.name}
                </button>
              );
            })}
          </div>

            {current.id === 'ride' ? <HomeRidePanel /> : !ticket ? (
              <div key={current.id} className="motion-enter flex flex-col gap-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-2xl font-semibold text-ink">{current.id === 'ridemate' ? `${BRAND} RideMate is Coming Soon` : current.soon ? 'Bus booking is coming soon' : current.title}</p>
                  <p className="mt-1 max-w-xl text-slate-600">{current.text}</p>
                </div>
                {current.to ? <div className="flex shrink-0 flex-wrap gap-3"><Link to={current.to} state={current.state} className="btn-primary">{current.action}</Link></div> : null}
              </div>
            ) : (
              <>
                <div className="grid items-end gap-x-3 gap-y-4 md:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)]">
                  <div>
                    <label htmlFor="home-origin" className="block text-sm font-medium text-slate-600">From</label>
                    <input form="ticket-form" id="home-origin" type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Origin city or station" className={ROUTE_INPUT} />
                  </div>
                  <button
                    type="button"
                    aria-label="Swap origin and destination"
                    onClick={() => { setOrigin(destination); setDestination(origin); }}
                    className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 text-ink transition-colors hover:border-ink hover:bg-slate-50"
                  >
                    <ArrowLeftRight className="h-4 w-4 rotate-90 md:rotate-0" aria-hidden="true" />
                  </button>
                  <div>
                    <label htmlFor="home-destination" className="block text-sm font-medium text-slate-600">To</label>
                    <input form="ticket-form" id="home-destination" type="text" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Destination city or station" className={ROUTE_INPUT} />
                  </div>
                </div>

                {formError ? <div role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{formError}</div> : null}
              </>
            )}
          </div>

          {!ticket ? null : (
            <div className="pass-stub flex flex-col justify-between gap-5 p-4 pt-6 sm:p-7">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
                <div>
                  <label htmlFor="home-date" className="block text-sm font-medium text-slate-600">Journey date</label>
                  <input form="ticket-form" id="home-date" type="date" min={todayStr} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="mt-1.5 h-12 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-ink" />
                </div>
                <div>
                  <span className="block text-sm font-medium text-slate-600">Passengers</span>
                  <div className="mt-1.5 flex h-12 items-center justify-between rounded-lg border border-slate-300 px-1">
                    <button type="button" aria-label="Decrease passengers" onClick={() => setPassengers((p) => Math.max(1, p - 1))} disabled={passengers <= 1} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-40"><Minus className="h-4 w-4" /></button>
                    <span className="text-lg font-semibold tabular-nums" aria-live="polite">{passengers}</span>
                    <button type="button" aria-label="Increase passengers" onClick={() => setPassengers((p) => Math.min(9, p + 1))} disabled={passengers >= 9} className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-40"><Plus className="h-4 w-4" /></button>
                  </div>
                </div>
              </div>
              <button type="submit" form="ticket-form" className="btn-primary min-h-[48px] w-full text-base">
                Start Booking
              </button>
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-sm text-slate-600">
          {current.id === 'ride' ? 'You see the ride, the driver and your share of the cost before you book.' : 'You pay only after reviewing your quotation.'}
        </p>
      </section>

      {rides ? <HomeRides /> : null}

      <section className="later mx-auto max-w-7xl px-4 pb-8 pt-20 sm:px-6 sm:pt-24">
        <CampaignBanner className="mb-14" />
        <h2 className="display-title">{rides ? 'Going further? Tickets too' : 'Travel your way'}</h2>
        <p className="mb-9 mt-3 max-w-xl text-lg leading-relaxed text-slate-600">Tell us where and when. Our team finds the ticket, and you always see the price before you pay.</p>
        <ServiceCards ticketsOnly={rides} />
      </section>

      <section id={rides ? 'how-tickets-work' : 'how-it-works'} className="later mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="display-title">{rides ? 'How a ticket request works' : 'How It Works'}</h2>
        <ol className="mt-10 grid lg:grid-cols-4">
          {STEPS.map((st, i) => {
            const StepIcon = st.icon;
            const last = i === STEPS.length - 1;
            return (
              <Reveal as="li" order={i} key={st.step} className="relative pb-10 pl-20 last:pb-0 lg:pb-0 lg:pl-0 lg:pr-8">
                {last ? null : <span aria-hidden="true" className="absolute bottom-0 left-[27px] top-14 w-0.5 bg-slate-300 lg:bottom-auto lg:left-14 lg:right-0 lg:top-[27px] lg:h-0.5 lg:w-auto" />}
                <span className={`absolute left-0 top-0 inline-flex h-14 w-14 items-center justify-center rounded-full border-2 lg:relative ${last ? 'border-action-700 bg-action-700 text-white' : 'border-ink bg-white text-ink'}`}>
                  <StepIcon className="h-6 w-6" aria-hidden="true" />
                </span>
                <h3 className="text-xl font-semibold text-ink lg:mt-6">{st.title}</h3>
                <p className="mt-2 leading-relaxed text-slate-600">{st.desc}</p>
              </Reveal>
            );
          })}
        </ol>
      </section>

      <section className="later border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="display-title">Why Choose {BRAND}</h2>
          <dl className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-6">
            {TRUST_ITEMS.map((item, i) => {
              const Icon = item.icon;
              return (
                <Reveal order={i % 3} key={item.title} className={i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
                  <dt className={`flex items-center gap-3 font-display font-semibold text-ink ${i < 2 ? 'text-2xl' : 'text-lg'}`}>
                    <Icon className={`shrink-0 text-action-700 ${i < 2 ? 'h-7 w-7' : 'h-5 w-5'}`} aria-hidden="true" />
                    {item.title}
                  </dt>
                  <dd className="mt-2 max-w-md leading-relaxed text-slate-600">{item.desc}</dd>
                </Reveal>
              );
            })}
          </dl>
        </div>
      </section>

      {rides ? null : <RideMatePromoBanner />}

      <section id="faq" className="later mx-auto grid max-w-7xl scroll-mt-20 gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 className="display-title">Frequently Asked Questions</h2>
          <p className="mt-3 text-lg text-slate-600">
            Need something else? <Link to="/contact" className="font-semibold text-action-700 underline underline-offset-4 hover:text-action-800">Contact us</Link>
          </p>
        </div>
        <div className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-8">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenFaq(open ? -1 : idx)}
                  className="flex min-h-[60px] w-full items-center justify-between gap-4 py-4 text-left text-lg font-semibold text-ink hover:text-action-700"
                >
                  <span>{item.q}</span>
                  <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open ? <p className="motion-enter max-w-2xl pb-6 leading-relaxed text-slate-600">{item.a}</p> : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
