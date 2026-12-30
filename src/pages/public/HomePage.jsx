import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bus,
  ChevronDown,
  CreditCard,
  FileCheck2,
  FileText,
  Headphones,
  IndianRupee,
  Mail,
  Minus,
  Plane,
  Plus,
  RefreshCw,
  Ticket,
  Train,
  Zap,
} from 'lucide-react';
import yatrasetuHero from '../../assets/yatrasetu-hero.webp';
import SetuBridge from '../../components/layout/SetuBridge';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getTodayIST } from '../../utils/istDate';

const TRUST_ITEMS = [
  { icon: RefreshCw, title: 'Fast Refund Initiation', desc: 'Targeted within 1 hour of approval. Actual credit time depends on your bank or payment provider.' },
  { icon: IndianRupee, title: 'Transparent Service Charges', desc: 'Clear fare and service charge breakdown before you pay.' },
  { icon: Ticket, title: 'Digital Ticket Delivery', desc: 'Download confirmed tickets from your dashboard or email.' },
  { icon: Headphones, title: 'Personal Booking Assistance', desc: 'Dedicated team handling your travel requests.' },
  { icon: Mail, title: 'Automatic Email Updates', desc: 'Instant notifications at every booking stage.' },
];

const SERVICES = [
  { icon: Train, title: 'Train Ticket Booking', desc: 'Normal reservation requests across Indian Railways routes with personal assistance.', serviceType: 'train', bookingType: 'normal' },
  { icon: Zap, title: 'Tatkal Booking Assistance', desc: 'Priority assistance for urgent last-minute Tatkal train ticket requests.', serviceType: 'train', bookingType: 'tatkal' },
  { icon: Plane, title: 'Flight Ticket Booking', desc: 'Domestic and international flight ticket assistance with clear quotations.', serviceType: 'flight', bookingType: 'normal' },
  { icon: Bus, title: 'Bus Ticket Booking', desc: 'Intercity bus ticket requests tailored to your schedule and boarding preference.', serviceType: 'bus', bookingType: 'normal' },
];

const STEPS = [
  { step: '01', icon: FileText, title: 'Submit Your Request', desc: 'Share your journey and passenger details.' },
  { step: '02', icon: FileCheck2, title: 'Receive Your Quotation', desc: 'Our team reviews your request and shares the applicable fare and service charges.' },
  { step: '03', icon: CreditCard, title: 'Complete Your Payment', desc: 'Review your quotation and complete payment.' },
  { step: '04', icon: Ticket, title: 'Receive Your Ticket', desc: 'Once successfully booked, receive your digital ticket through your dashboard and email. Confirmation depends on availability and successful processing.' },
];

const FAQS = [
  { q: 'How do I request a ticket?', a: 'Select your travel mode above, enter your route, date, and passenger count, and submit your request through the booking form.' },
  { q: 'How does Tatkal booking assistance work?', a: 'Choose Train and select Tatkal booking. Our team reviews your request and assists with urgent Tatkal reservation processing.' },
  { q: 'When do I need to pay?', a: 'You only pay after our team reviews your request and sends you a quotation with the fare and service charges.' },
  { q: 'How do I receive my quotation?', a: 'Your quotation appears in your customer dashboard and is also sent to your registered email address.' },
  { q: 'What happens if my ticket cannot be booked?', a: 'If your ticket cannot be confirmed, our team initiates a full refund of your verified payment.' },
  { q: 'How do I download my confirmed ticket?', a: 'Once issued, your digital ticket is available in My Bookings and attached to your confirmation email.' },
  { q: 'How can I track my refund?', a: 'You can view real-time refund status, UTR details, and proof directly on your booking details page.' },
  { q: 'How long does refund processing take?', a: 'We target refund initiation within 1 hour of approval; actual bank credit time depends on your bank or payment provider.' },
  { q: 'How can I contact customer support?', a: 'Visit the Contact page or use the agency email and phone number listed in the footer.' },
  { q: 'What is YatraSetu RideMate?', a: isRideMateEnabled() ? 'Explore community ride sharing for two-wheelers and four-wheelers in the RideMate preview.' : 'YatraSetu RideMate is our upcoming community ride-sharing service for two-wheelers and four-wheelers, currently under development.' },
];

const ROUTE_INPUT = 'mt-1 h-14 w-full border-0 border-b-2 border-slate-300 bg-transparent px-0 font-display text-xl font-semibold text-ink placeholder:font-sans placeholder:text-lg placeholder:font-normal placeholder:text-slate-500 focus:border-ink focus:outline-none focus:ring-0 sm:text-2xl';

function scrollToId(id) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth' });
}

export default function HomePage() {
  useDocumentTitle('YatraSetu Travels — Train, Tatkal, Flight & Bus Booking Assistance');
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
  const [serviceTab, setServiceTab] = useState('train');
  const [bookingType, setBookingType] = useState('normal');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [travelDate, setTravelDate] = useState(todayStr);
  const [passengers, setPassengers] = useState(1);
  const [formError, setFormError] = useState('');
  const [openFaq, setOpenFaq] = useState(0);

  function handleStartBooking(e) {
    e.preventDefault();
    setFormError('');
    if (serviceTab === 'ridemate') return;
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
        bookingType: serviceTab === 'train' ? bookingType : 'normal',
        origin: origin.trim(),
        destination: destination.trim(),
        travelDate,
        passengers,
      },
    });
  }

  function handleServiceCardClick(card) {
    navigate('/customer/bookings/new', {
      state: {
        serviceType: card.serviceType,
        bookingType: card.bookingType,
      },
    });
  }

  return (
    <div>
      <section className="on-dark relative overflow-hidden bg-ink pb-32 text-white sm:pb-36">
        <SetuBridge />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 pt-10 sm:px-6 sm:pt-14 lg:grid-cols-12 lg:gap-4">
          <div className="lg:col-span-6">
            <h1 className="text-[2.6rem] font-bold leading-[1.02] sm:text-6xl lg:text-5xl xl:text-[4.25rem]">
              Your journey,
              <span className="block text-glow">our responsibility.</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-300">
              From everyday travel to urgent Tatkal bookings, get personal assistance for your train, flight and bus journeys.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" onClick={() => scrollToId('booking-panel')} className="btn-glow">
                Start Booking
              </button>
              <button type="button" onClick={() => scrollToId('how-it-works')} className="btn-ghost-dark">
                How It Works
              </button>
            </div>
          </div>
          <div className="lg:col-span-6">
            <img
              src={yatrasetuHero}
              alt="YatraSetu Travels train, flight and bus booking assistance"
              width={1200}
              height={649}
              className="animate-fade-up mx-auto h-auto w-full max-w-[760px]"
            />
          </div>
        </div>
      </section>

      <section id="booking-panel" aria-label="Request a booking" className="relative mx-auto -mt-16 max-w-6xl scroll-mt-24 px-4 sm:px-6">
        <form onSubmit={handleStartBooking} className={serviceTab === 'ridemate' ? 'rounded-2xl bg-white shadow-lift' : 'pass'}>
          <div className="min-w-0 p-4 sm:p-7">
            <div className="mb-5 grid grid-cols-4 border-b border-slate-200 sm:flex" role="tablist" aria-label="Travel service">
            {[
              { id: 'train', label: 'Train', icon: Train },
              { id: 'flight', label: 'Flight', icon: Plane },
              { id: 'bus', label: 'Bus', icon: Bus },
              { id: 'ridemate', label: isRideMateEnabled() ? 'RideMate' : 'RideMate (Coming Soon)', icon: Zap },
            ].map((t) => {
              const Icon = t.icon;
              const active = serviceTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { if (t.id === 'ridemate' && isRideMateEnabled()) return navigate('/ridemate'); setServiceTab(t.id); setFormError(''); }}
                  className={`inline-flex min-h-[44px] flex-col items-center gap-1 border-b-[3px] px-1 py-2 text-sm font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-4 sm:text-base ${
                    active ? 'border-action-700 text-ink' : 'border-transparent text-slate-600 hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

            {serviceTab === 'ridemate' ? (
              <div className="py-4">
                <p className="text-lg font-semibold text-ink">YatraSetu RideMate is Coming Soon</p>
                <p className="mt-1 text-slate-600">Community ride-sharing for two-wheelers and four-wheelers is currently under development.</p>
              </div>
            ) : (
              <>
                {serviceTab === 'train' ? (
                  <div className="mb-5 inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Train booking type">
                    {[['normal', 'Normal booking'], ['tatkal', 'Tatkal booking']].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={bookingType === value}
                        onClick={() => setBookingType(value)}
                        className={`min-h-[40px] rounded-md px-4 text-sm font-semibold transition-colors ${bookingType === value ? 'bg-white text-ink shadow-sm' : 'text-slate-600 hover:text-ink'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="grid items-end gap-x-3 gap-y-4 md:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)]">
                  <div>
                    <label htmlFor="home-origin" className="block text-sm font-medium text-slate-600">From</label>
                    <input id="home-origin" type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Origin city or station" className={ROUTE_INPUT} />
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
                    <input id="home-destination" type="text" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Destination city or station" className={ROUTE_INPUT} />
                  </div>
                </div>

                {formError ? <div role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{formError}</div> : null}
              </>
            )}
          </div>

          {serviceTab === 'ridemate' ? null : (
            <div className="pass-stub flex flex-col justify-between gap-5 p-4 pt-6 sm:p-7">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
                <div>
                  <label htmlFor="home-date" className="block text-sm font-medium text-slate-600">Journey date</label>
                  <input id="home-date" type="date" min={todayStr} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="mt-1.5 h-12 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base text-ink" />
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
              <button type="submit" className="btn-primary min-h-[48px] w-full text-base">
                Start Booking
              </button>
            </div>
          )}
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">
          You pay only after reviewing your quotation.
        </p>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-8 pt-20 sm:px-6 sm:pt-28">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="display-title">Travel your way</h2>
            <p className="mt-3 max-w-sm text-lg leading-relaxed text-slate-600">One platform for your everyday journeys and last-minute travel needs.</p>
          </div>
          <ul className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-8">
            {SERVICES.map((s) => {
              const Icon = s.icon;
              return (
                <li key={s.title} className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-4 gap-y-4 py-6 sm:grid-cols-[56px_minmax(0,1fr)_auto] sm:gap-x-6">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-ink text-glow sm:h-14 sm:w-14">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-xl font-semibold text-ink">{s.title}</h3>
                    <p className="mt-1 leading-relaxed text-slate-600">{s.desc}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Request Booking: ${s.title}`}
                    onClick={() => handleServiceCardClick(s)}
                    className="btn-secondary col-start-2 min-h-[44px] justify-self-start sm:col-start-3"
                  >
                    Request Booking
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="display-title">How It Works</h2>
        <ol className="mt-10 grid lg:grid-cols-4">
          {STEPS.map((st, i) => {
            const StepIcon = st.icon;
            const last = i === STEPS.length - 1;
            return (
              <li key={st.step} className="relative pb-10 pl-20 last:pb-0 lg:pb-0 lg:pl-0 lg:pr-8">
                {last ? null : <span aria-hidden="true" className="absolute bottom-0 left-[27px] top-14 w-0.5 bg-slate-300 lg:bottom-auto lg:left-14 lg:right-0 lg:top-[27px] lg:h-0.5 lg:w-auto" />}
                <span className={`absolute left-0 top-0 inline-flex h-14 w-14 items-center justify-center rounded-full border-2 lg:relative ${last ? 'border-action-700 bg-action-700 text-white' : 'border-ink bg-white text-ink'}`}>
                  <StepIcon className="h-6 w-6" aria-hidden="true" />
                </span>
                <h3 className="text-xl font-semibold text-ink lg:mt-6">{st.title}</h3>
                <p className="mt-2 leading-relaxed text-slate-600">{st.desc}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="display-title">Why Choose YatraSetu</h2>
          <dl className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-6">
            {TRUST_ITEMS.map((item, i) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className={i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
                  <dt className={`flex items-center gap-3 font-display font-semibold text-ink ${i < 2 ? 'text-2xl' : 'text-lg'}`}>
                    <Icon className={`shrink-0 text-action-700 ${i < 2 ? 'h-7 w-7' : 'h-5 w-5'}`} aria-hidden="true" />
                    {item.title}
                  </dt>
                  <dd className="mt-2 max-w-md leading-relaxed text-slate-600">{item.desc}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </section>

      <RideMatePromoBanner />

      <section id="faq" className="mx-auto grid max-w-7xl scroll-mt-20 gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12">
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
