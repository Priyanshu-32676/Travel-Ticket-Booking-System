import { useNavigate } from 'react-router-dom';
import { Bus, CheckCircle2, IndianRupee, Plane, Train, Zap } from 'lucide-react';
import servicesHero from '../../assets/services-hero.webp';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import PageHero from '../../components/layout/PageHero';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { scrollToElement } from '../../utils/scroll';

const SERVICE_SECTIONS = [
  {
    id: 'train-normal',
    icon: Train,
    title: 'Normal Train Booking',
    serviceType: 'train',
    bookingType: 'normal',
    description: 'End-to-end assistance for standard Indian Railways reservations across sleeper, AC, and chair car classes.',
    options: ['Sleeper (SL), 3A, 2A, 1A, CC, EC', 'Berth & quota preferences', 'Multi-passenger group requests'],
    required: ['Origin & destination stations', 'Journey date & class preference', 'Passenger names, ages & genders'],
    conditions: 'Ticket confirmation depends on seat availability at the time of processing.',
  },
  {
    id: 'train-tatkal',
    icon: Zap,
    title: 'Tatkal Booking Assistance',
    serviceType: 'train',
    bookingType: 'tatkal',
    description: 'Focused assistance for urgent last-minute Tatkal train ticket requests.',
    options: ['AC & Non-AC Tatkal classes', 'Priority request review', 'Fast digital ticket delivery'],
    required: ['Confirmed passenger details in advance', 'Valid ID details as per railway rules', 'Timely quotation payment'],
    conditions: 'Tatkal bookings are subject to strict railway opening windows and live seat availability.',
  },
  {
    id: 'flight',
    icon: Plane,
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
    icon: Bus,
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
  useDocumentTitle('Services — YatraSetu Travels');
  const navigate = useNavigate();

  function handleRequest(service) {
    navigate('/customer/bookings/new', {
      state: {
        serviceType: service.serviceType,
        bookingType: service.bookingType,
      },
    });
  }

  return (
    <div className="bg-[#F5F7FB]">
      <PageHero
        title="Travel services for"
        highlight=" every journey."
        intro="Submit your travel request, receive a transparent quotation, and get personal assistance from request to digital ticket delivery."
        image={servicesHero}
        imageAlt="YatraSetu Travels train, flight, bus and luggage illustration"
        action={
          <button type="button" onClick={() => scrollToElement(document.getElementById('services-list'))} className="btn-glow">
            Explore Services
          </button>
        }
      />

      <section id="services-list" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-8 sm:px-6 sm:py-12">
        <div className="divide-y divide-slate-200">
          {SERVICE_SECTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <article key={s.id} className="grid gap-8 py-12 lg:grid-cols-12 lg:gap-12">
                <div className="lg:col-span-5">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-ink text-glow">
                    <Icon className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <h2 className="mt-5 text-2xl font-bold text-ink sm:text-3xl">{s.title}</h2>
                  <p className="mt-3 text-lg leading-relaxed text-slate-600">{s.description}</p>
                  <button type="button" onClick={() => handleRequest(s)} className="btn-primary mt-6">
                    Request Booking
                  </button>
                </div>
                <div className="lg:col-span-7">
                  <div className="card-surface grid gap-8 p-6 sm:grid-cols-2 sm:p-8">
                    <div>
                      <h3 className="text-lg font-semibold text-ink">Supported options</h3>
                      <ul className="mt-3 space-y-2.5 text-slate-600">
                        {s.options.map((opt) => (
                          <li key={opt} className="flex items-start gap-2.5">
                            <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                            <span>{opt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-ink">What we need from you</h3>
                      <ul className="mt-3 list-disc space-y-2.5 pl-5 text-slate-600 marker:text-action-700">
                        {s.required.map((req) => <li key={req}>{req}</li>)}
                      </ul>
                    </div>
                    <p className="border-t border-dashed border-slate-300 pt-5 text-sm leading-relaxed text-slate-600 sm:col-span-2">
                      <strong className="font-semibold text-ink">Important:</strong> {s.conditions}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-4 flex flex-col gap-4 rounded-2xl bg-action-50 p-6 sm:flex-row sm:p-8">
          <IndianRupee className="h-7 w-7 shrink-0 text-action-700" aria-hidden="true" />
          <div>
            <h2 className="text-2xl font-bold text-ink">Transparent Pricing</h2>
            <p className="mt-2 max-w-3xl leading-relaxed text-slate-700">
              Every quotation clearly itemizes the base ticket fare, applicable agency service charges, and any payment or operator charges before you pay. You never pay until you review and accept your quotation.
            </p>
          </div>
        </div>
      </section>

      <RideMatePromoBanner />
    </div>
  );
}
