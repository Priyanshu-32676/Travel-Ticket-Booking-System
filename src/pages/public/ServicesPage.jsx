import { useNavigate } from 'react-router-dom';
import { Bus, CheckCircle2, IndianRupee, Plane, Train, Zap } from 'lucide-react';
import servicesHero from '../../assets/services-hero.webp';
import RideMatePromoBanner from '../../components/ridemate/RideMatePromoBanner';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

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
      <section className="bg-[#0B1739] py-12 text-white sm:py-14">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <span className="inline-block rounded-full border border-white/15 bg-[#142650] px-3.5 py-1 text-xs font-bold text-[#F97316]">
              Our Services
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Travel services for
              <span className="block text-[#F97316]">every journey.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm text-slate-300">
              Submit your travel request, receive a transparent quotation, and get personal assistance from request to digital ticket delivery.
            </p>
            <button
              type="button"
              onClick={() => document.getElementById('services-list')?.scrollIntoView({ behavior: 'smooth' })}
              className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#C2410C]"
            >
              Explore Services
            </button>
          </div>
          <div className="flex justify-center lg:col-span-6 lg:justify-end">
            <img
              src={servicesHero}
              alt="YatraSetu Travels train, flight, bus and luggage illustration"
              className="max-h-72 w-auto max-w-full object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.45)] lg:max-w-[540px]"
            />
          </div>
        </div>
      </section>

      <section id="services-list" className="mx-auto max-w-7xl space-y-6 px-4 py-12 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {SERVICE_SECTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.id} className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex rounded-xl bg-orange-50 p-3 text-[#F97316]">
                      <Icon className="h-6 w-6" />
                    </span>
                    <h2 className="text-xl font-extrabold text-[#0B1739]">{s.title}</h2>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#475569]">{s.description}</p>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#0B1739]">Supported Options</h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-[#475569]">
                        {s.options.map((opt) => (
                          <li key={opt} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
                            <span>{opt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#0B1739]">Required Information</h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-[#475569]">
                        {s.required.map((req) => (
                          <li key={req} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F97316]" />
                            <span>{req}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-[#475569]">
                    <strong className="text-[#0B1739]">Important:</strong> {s.conditions}
                  </p>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => handleRequest(s)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F97316] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#C2410C]"
                  >
                    Request Booking
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <IndianRupee className="h-5 w-5 text-[#F97316]" />
            <h2 className="text-lg font-extrabold text-[#0B1739]">Transparent Pricing</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">
            Every quotation clearly itemizes the base ticket fare, applicable agency service charges, and any payment or operator charges before you pay. You never pay until you review and accept your quotation.
          </p>
        </div>
      </section>

      <RideMatePromoBanner />
    </div>
  );
}
