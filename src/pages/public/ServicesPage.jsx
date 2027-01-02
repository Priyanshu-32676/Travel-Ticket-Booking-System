import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, IndianRupee } from 'lucide-react';
import { SERVICES_HERO } from '../../utils/heroes';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import Landscape from '../../components/look/Landscape';
import PageHero from '../../components/layout/PageHero';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { scrollToElement } from '../../utils/scroll';
import { COMPANY } from '../../config/brand';

const SERVICE_SECTIONS = [
  {
    id: 'train-normal',
    title: 'Train Ticket Booking',
    serviceType: 'train',
    bookingType: 'normal',
    description: 'End-to-end assistance for standard Indian Railways reservations across sleeper, AC, and chair car classes.',
    options: ['Sleeper (SL), 3A, 2A, 1A, CC, EC', 'Berth & quota preferences', 'Multi-passenger group requests'],
    required: ['Origin & destination stations', 'Journey date & class preference', 'Passenger names, ages & genders'],
    conditions: 'Ticket confirmation depends on seat availability at the time of processing.',
  },
  {
    id: 'flight',
    title: 'Flight Ticket Booking',
    serviceType: 'flight',
    bookingType: 'normal',
    description: 'Personal assistance for domestic and international flight ticket bookings with clear fare quotations.',
    options: ['One-way & round-trip requests', 'Preferred departure time windows', 'Cabin class selection'],
    required: ['Departure & arrival airports/cities', 'Travel dates & passenger count', 'Full passenger names matching ID/passport'],
    conditions: 'Airfares are dynamic until ticket issuance; quotation validity windows apply.',
  },
  {
    id: 'bus',
    title: 'Bus Ticket Booking',
    serviceType: 'bus',
    bookingType: 'normal',
    description: 'Intercity bus reservation assistance tailored to your boarding point and seat preferences.',
    options: ['AC Sleeper, Semi-Sleeper & Seater', 'Preferred boarding & dropping points', 'Day & overnight schedules'],
    required: ['Origin & destination cities', 'Journey date & preferred timing', 'Passenger contact & age details'],
    conditions: 'Operator schedules and seat availability are confirmed at the time of booking.',
  },
];

export default function ServicesPage() {
  useDocumentTitle('Services');
  const navigate = useNavigate();
  const { settings } = useAgencySettings();
  const soon = (s) => s.id === 'bus' && settings?.busEnabled !== true;

  function handleRequest(service) {
    if (soon(service)) { navigate('/bus'); return; }
    navigate('/customer/bookings/new', {
      state: {
        serviceType: service.serviceType,
        bookingType: service.bookingType,
      },
    });
  }

  return (
    <div>
      <PageHero
        title="Travel services for"
        highlight=" every journey."
        intro="Submit your travel request, receive a transparent quotation, and get personal assistance from request to digital ticket delivery."
        image={SERVICES_HERO}
        imageAlt={`${COMPANY} train, flight, bus and luggage illustration`}
        action={
          <button type="button" onClick={() => scrollToElement(document.getElementById('services-list'))} className="btn-glow">
            Explore Services
          </button>
        }
      />

      <section id="services-list" className="site-page scroll-mt-20">
        <ul className="grid items-start gap-5 lg:grid-cols-3">
          {SERVICE_SECTIONS.map((s) => (
            <li key={s.id} className={`v-window ${soon(s) ? 'is-soon' : ''}`}>
              <Landscape type={s.serviceType} />
              {soon(s) ? <span className="v-window-soon">Coming soon</span> : null}
              <div className="v-window-words">
                <h2 className="v-window-title">{s.title}</h2>
                <p className="text-slate-600">{s.description}</p>
                <button type="button" onClick={() => handleRequest(s)} className={`${soon(s) ? 'btn-secondary' : 'btn-primary'} mt-4 min-h-[52px] w-full`}>{soon(s) ? 'Get notified' : 'Request Booking'}</button>
                <details className="group mt-2"><summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between text-[15px] font-bold text-ink [&::-webkit-details-marker]:hidden">What you can ask for<ChevronDown className="h-5 w-5 text-action-700 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                  <div className="space-y-4 pb-3 text-[15px] text-slate-600">
                    <ul className="space-y-2">{s.options.map((o) => <li key={o} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{o}</li>)}</ul>
                    <div className="v-well p-4"><h3 className="font-bold text-ink">What we need from you</h3><ul className="mt-2 list-disc space-y-1 pl-5 marker:text-action-700">{s.required.map((r) => <li key={r}>{r}</li>)}</ul></div>
                  </div></details>
                <p className="border-t border-slate-100 pt-3 text-[13px] text-slate-600">{s.conditions}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="v-sun mt-5 flex items-start gap-4 p-6 sm:items-center sm:p-8"><IndianRupee className="h-8 w-8 shrink-0" aria-hidden="true" /><div><h2 className="v-show-title !text-inherit">Transparent Pricing</h2><p className="mt-1.5 max-w-3xl sm:text-lg">Every quotation shows the ticket fare, our service charge and any payment charge. You never pay until you accept it.</p></div></div>
      </section>

      <RideMatePromoBanner />
    </div>
  );
}
