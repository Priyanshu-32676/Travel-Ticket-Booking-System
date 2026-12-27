import { Link } from 'react-router-dom';
import { Bus, Plane, Train } from 'lucide-react';
import heroTrainImg from '../../assets/hero-train.webp';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const SERVICE_TILES = [
  { name: 'Train', icon: Train },
  { name: 'Flight', icon: Plane },
  { name: 'Bus', icon: Bus },
];

export default function HomePage() {
  useDocumentTitle('Home');
  const { settings } = useAgencySettings();
  const { role } = useAuth();

  const bookTicketTarget =
    role === 'admin' ? '/admin/bookings' : '/customer/bookings/new';

  const hasContactInfo = Boolean(
    settings?.phone || settings?.email || settings?.address
  );

  return (
    <div>
      <section className="relative overflow-hidden border-b border-slate-200 bg-slate-900">
        <img
          src={heroTrainImg}
          alt="Passenger train crossing a bridge through hills"
          width={1600}
          height={900}
          loading="eager"
          className="absolute inset-0 h-full w-full object-cover object-[55%_55%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/45 to-slate-950/15"
        />

        <div className="container-page relative py-20 sm:py-28">
          <div className="max-w-lg">
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Book your ticket
            </h1>
            <div className="mt-6">
              <Link to={bookTicketTarget} className="btn-primary">
                Book a ticket
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16">
        <div className="container-page">
          <div className="grid gap-4 sm:grid-cols-3">
            {SERVICE_TILES.map(({ name, icon: Icon }) => (
              <div
                key={name}
                className="card-surface flex items-center gap-3 p-6"
              >
                <div className="rounded-md border border-slate-200 bg-brand-50 p-2.5 text-brand-800">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-base font-semibold text-slate-900">
                  {name}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {hasContactInfo ? (
        <section className="border-t border-slate-200 bg-white py-12">
          <div className="container-page">
            <dl className="grid gap-4 sm:grid-cols-3">
              {settings?.phone ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Phone
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.phone}
                  </dd>
                </div>
              ) : null}
              {settings?.email ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Email
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.email}
                  </dd>
                </div>
              ) : null}
              {settings?.address ? (
                <div className="rounded-lg border border-slate-200 p-4">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Address
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-slate-900">
                    {settings.address}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>
      ) : null}
    </div>
  );
}
