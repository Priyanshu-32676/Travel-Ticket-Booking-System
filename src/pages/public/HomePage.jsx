import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bus,
  CheckCircle2,
  ChevronDown,
  Clock,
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
  ShieldCheck,
  Ticket,
  Train,
  Zap,
} from 'lucide-react';
import yatrasetuHero from '../../assets/yatrasetu-hero.webp';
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
      {/* Hero Section */}
      <section className="bg-[#0B1739] pb-16 pt-7 text-white sm:pb-20 sm:pt-10">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <span className="inline-block rounded-full border border-white/15 bg-[#142650] px-3.5 py-1 text-xs font-bold tracking-wide text-[#FB923C]">
              YatraSetu Travels
            </span>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
              Your journey,
              <span className="block text-[#FB923C]">our responsibility.</span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              From everyday travel to urgent Tatkal bookings, get personal assistance for your train, flight and bus journeys.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => document.getElementById('booking-panel')?.scrollIntoView({ behavior: 'smooth' })}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#C2410C] px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#9A3412]"
              >
                Start Booking
              </button>
              <button
                type="button"
                onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-white/25 px-6 py-3 text-sm font-bold text-white hover:bg-white/10"
              >
                How It Works
              </button>
            </div>
          </div>

          <div className="flex justify-center lg:col-span-6">
            <img
              src={yatrasetuHero}
              alt="YatraSetu Travels train, flight and bus booking assistance"
              className="max-h-44 w-full object-contain sm:max-h-64 lg:max-h-72"
            />
          </div>
        </div>
      </section>

      {/* Floating Smart Booking Panel */}
      <section id="booking-panel" className="scroll-mt-20 mx-auto -mt-10 max-w-6xl px-4 sm:px-6">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-3" role="tablist" aria-label="Travel service">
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
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    active ? 'bg-[#0B1739] text-white' : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {serviceTab === 'ridemate' ? (
            <div className="rounded-2xl bg-slate-50 p-5 text-center">
              <p className="text-sm font-bold text-[#0B1739]">YatraSetu RideMate is Coming Soon</p>
              <p className="mt-1 text-xs text-[#475569]">Community ride-sharing for two-wheelers and four-wheelers is currently under development.</p>
            </div>
          ) : (
            <form onSubmit={handleStartBooking} className="space-y-4">
              {serviceTab === 'train' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setBookingType('normal')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${bookingType === 'normal' ? 'bg-orange-100 text-[#C2410C]' : 'bg-slate-100 text-[#475569]'}`}
                  >
                    Normal booking
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingType('tatkal')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${bookingType === 'tatkal' ? 'bg-orange-100 text-[#C2410C]' : 'bg-slate-100 text-[#475569]'}`}
                  >
                    Tatkal booking
                  </button>
                </div>
              ) : null}

              <div className="grid gap-3 lg:grid-cols-12">
                <div className="lg:col-span-3">
                  <label htmlFor="home-origin" className="block text-xs font-semibold text-[#475569]">From</label>
                  <input id="home-origin" type="text" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Origin city or station" className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2.5 text-sm" />
                </div>
                <div className="flex items-end justify-center lg:col-span-1">
                  <button type="button" aria-label="Swap origin and destination" onClick={() => { setOrigin(destination); setDestination(origin); }} className="min-h-[44px] rounded-xl border border-[#E2E8F0] p-2.5 text-[#0B1739] hover:bg-slate-50">
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="lg:col-span-3">
                  <label htmlFor="home-destination" className="block text-xs font-semibold text-[#475569]">To</label>
                  <input id="home-destination" type="text" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Destination city or station" className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2.5 text-sm" />
                </div>
                <div className="lg:col-span-2">
                  <label htmlFor="home-date" className="block text-xs font-semibold text-[#475569]">Journey date</label>
                  <input id="home-date" type="date" min={todayStr} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2.5 text-sm" />
                </div>
                <div className="lg:col-span-3">
                  <span className="block text-xs font-semibold text-[#475569]">Passengers</span>
                  <div className="mt-1 flex items-center justify-between rounded-xl border border-[#E2E8F0] px-3 py-1.5">
                    <button type="button" aria-label="Decrease passengers" onClick={() => setPassengers((p) => Math.max(1, p - 1))} disabled={passengers <= 1} className="rounded-lg p-1.5 disabled:opacity-40"><Minus className="h-4 w-4" /></button>
                    <span className="text-sm font-bold">{passengers}</span>
                    <button type="button" aria-label="Increase passengers" onClick={() => setPassengers((p) => Math.min(9, p + 1))} disabled={passengers >= 9} className="rounded-lg p-1.5 disabled:opacity-40"><Plus className="h-4 w-4" /></button>
                  </div>
                </div>
              </div>

              {formError ? <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">{formError}</div> : null}

              <div className="flex justify-end">
                <button type="submit" className="min-h-[44px] w-full rounded-xl bg-[#C2410C] px-6 py-3 text-sm font-bold text-white hover:bg-[#9A3412] sm:w-auto">
                  Start Booking
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

{/* Trust & Service Highlights */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {TRUST_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-lg border border-[#E2E8F0] bg-white p-4">
                <Icon className="h-5 w-5 text-[#FB923C]" />
                <h3 className="mt-2.5 text-sm font-bold text-[#0B1739]">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Our Services */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Travel your way</h2>
          <p className="mt-2 text-sm text-[#475569]">One platform for your everyday journeys and last-minute travel needs.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div>
                  <div className="inline-flex rounded-xl bg-orange-50 p-3 text-[#FB923C]">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 text-base font-extrabold text-[#0B1739]">{s.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">{s.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleServiceCardClick(s)}
                  className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0B1739] px-4 py-2 text-xs font-bold text-white hover:bg-[#142650]"
                >
                  Request Booking
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="mb-8 text-center text-2xl font-extrabold text-[#0B1739] sm:text-3xl">How It Works</h2>
        <div className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="pointer-events-none absolute left-12 right-12 top-10 hidden h-0.5 bg-[#E2E8F0] lg:block" aria-hidden="true" />
          {STEPS.map((st) => {
            const StepIcon = st.icon;
            return (
              <div key={st.step} className="relative rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-[#FB923C]">
                    <StepIcon className="h-5 w-5" />
                  </span>
                  <span className="rounded-full bg-[#0B1739] px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider text-white">STEP {st.step}</span>
                </div>
                <h3 className="mt-4 text-base font-extrabold text-[#0B1739]">{st.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">{st.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* RideMate Promotional Section */}
      <RideMatePromoBanner />

      {/* Why Choose YatraSetu */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <h2 className="mb-6 text-center text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Why Choose YatraSetu</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Headphones, title: 'Personalized booking assistance' },
            { icon: FileCheck2, title: 'Transparent quotations' },
            { icon: Clock, title: 'Booking status tracking' },
            { icon: Ticket, title: 'Digital ticket management' },
            { icon: RefreshCw, title: 'Refund tracking' },
            { icon: ShieldCheck, title: 'Customer support' },
          ].map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.title} className="flex items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#059669]" />
                <Icon className="h-4 w-4 shrink-0 text-[#0B1739]" />
                <span className="text-sm font-bold text-[#0F172A]">{b.title}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <h2 className="mb-6 text-center text-2xl font-extrabold text-[#0B1739] sm:text-3xl">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q} className="rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenFaq(open ? -1 : idx)}
                  className="flex min-h-[44px] w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-[#0B1739]"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open ? <div className="border-t border-[#E2E8F0] px-5 py-3 text-xs leading-relaxed text-[#475569]">{item.a}</div> : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
