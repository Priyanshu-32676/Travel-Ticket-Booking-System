import { Link } from 'react-router-dom';
import { Building2, Bus, Compass, Plane, Train } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const SERVICES = [
  {
    icon: Train,
    title: 'Train Ticket Booking (Tatkal & Normal)',
    details:
      'Submit Normal or Tatkal train requests with train number or name, travel class, boarding station, and berth preference.',
  },
  {
    icon: Plane,
    title: 'Flight Ticket Booking',
    details:
      'Request one-way or round-trip domestic and international flight quotes with passenger details and travel preferences.',
  },
  {
    icon: Bus,
    title: 'Bus Ticket Booking',
    details:
      'Request intercity AC, non-AC, sleeper, or seater bus tickets with preferred boarding points.',
  },
  {
    icon: Building2,
    title: 'Hotel Booking',
    details:
      'Request hotel stays aligned with your travel dates, guest count, and room requirements.',
  },
  {
    icon: Compass,
    title: 'Other Travel Assistance',
    details:
      'Submit custom multi-leg itinerary or special travel assistance requests for agency review and quotation.',
  },
];

export default function ServicesPage() {
  useDocumentTitle('Services');
  const { isAuthenticated, role } = useAuth();
  const ctaTarget = isAuthenticated
    ? role === 'admin'
      ? '/admin/bookings'
      : '/customer/bookings/new'
    : '/login';

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Services</h1>
        <p className="mt-2 text-base text-slate-600">
          Every booking request is reviewed by our agency team, quoted transparently, and processed after payment verification.
        </p>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {SERVICES.map(({ icon: Icon, title, details }) => (
          <div key={title} className="card-surface flex items-start gap-4 p-6">
            <div className="rounded-md border border-slate-200 bg-brand-50 p-2.5 text-brand-800">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{details}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8">
        <Link to={ctaTarget} className="btn-primary">
          Book a ticket
        </Link>
      </div>
    </div>
  );
}
