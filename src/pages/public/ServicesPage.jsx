import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, IndianRupee } from 'lucide-react';
import { SERVICES_HERO } from '../../utils/heroes';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import Vehicle from '../../components/art/Vehicles';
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
    <div className="bg-[#F7F8FA]">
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

      <section id="services-list" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-7 sm:px-6 sm:py-12">
        <ul className="grid items-start gap-4 lg:grid-cols-3 lg:gap-5">
          {SERVICE_SECTIONS.map((s) => (
            <li key={s.id} className="card-surface p-5 sm:p-6">
              <div className="flex items-center gap-4"><span className="service grid h-16 w-24 shrink-0 place-items-center rounded-2xl bg-slate-100"><Vehicle type={s.serviceType} className="h-auto max-h-12 w-20" /></span>
                <div><h2 className="text-lg font-extrabold leading-tight text-ink">{s.title}</h2>{soon(s) ? <p className="mt-1.5 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">Coming soon</p> : null}</div></div>
              <p className="mt-4 text-slate-600">{s.description}</p>
              <button type="button" onClick={() => handleRequest(s)} className={`${soon(s) ? 'btn-secondary' : 'btn-primary'} mt-4 min-h-[48px] w-full`}>{soon(s) ? 'Get notified' : 'Request Booking'}</button>
              <details className="group mt-2"><summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">What you can ask for<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                <div className="space-y-4 pb-1 text-sm text-slate-600">
                  <ul className="space-y-1.5">{s.options.map((o) => <li key={o} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{o}</li>)}</ul>
                  <div><h3 className="font-bold text-ink">What we need from you</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-action-700">{s.required.map((r) => <li key={r}>{r}</li>)}</ul></div>
                </div></details>
              <p className="mt-1 border-t border-slate-100 pt-3 text-[13px] text-slate-600">{s.conditions}</p>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex gap-3.5 rounded-2xl bg-orange-50 p-5 ring-1 ring-inset ring-orange-100"><IndianRupee className="h-6 w-6 shrink-0 text-action-700" aria-hidden="true" /><div><h2 className="font-extrabold text-ink">Transparent Pricing</h2><p className="mt-1 text-slate-700">Every quotation shows the ticket fare, our service charge and any payment charge. You never pay until you accept it.</p></div></div>
      </section>

      <RideMatePromoBanner />
    </div>
  );
}
