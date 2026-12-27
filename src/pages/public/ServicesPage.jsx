import { Link } from 'react-router-dom';
import { Bus, Plane, Train } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const SERVICES = [
  { name: 'Train', icon: Train },
  { name: 'Flight', icon: Plane },
  { name: 'Bus', icon: Bus },
];

export default function ServicesPage() {
  useDocumentTitle('Services');
  const { role } = useAuth();
  const bookTarget =
    role === 'admin' ? '/admin/bookings' : '/customer/bookings/new';

  return (
    <div className="container-page py-12 sm:py-16">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Services</h1>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {SERVICES.map(({ name, icon: Icon }) => (
          <div
            key={name}
            className="card-surface flex items-center justify-between gap-4 p-6"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-md border border-slate-200 bg-brand-50 p-2.5 text-brand-800">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">{name}</h2>
            </div>
            <Link to={bookTarget} className="btn-primary">
              Book
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
