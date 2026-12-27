import { Link } from 'react-router-dom';
import { Bus, Plane, Train } from 'lucide-react';
import heroTrainImg from '../../assets/hero-train.webp';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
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
    <section className="relative flex min-h-[calc(100dvh-4rem)] flex-col justify-between overflow-hidden bg-slate-900 lg:h-[calc(100dvh-4rem)]">
      <img
        src={heroTrainImg}
        alt="Passenger train crossing a bridge through hills"
        width={1600}
        height={900}
        loading="eager"
        className="animate-hero-zoom absolute inset-0 h-full w-full object-cover object-[55%_55%]"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-slate-950/55 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent"
      />

      <div className="container-page relative z-10 pt-8 sm:pt-10">
        <h1 className="animate-fade-up text-2xl font-bold text-white sm:text-3xl">
          Services
        </h1>
      </div>

      <div className="relative z-10">
        <div className="container-page pb-4 pt-8">
          <div className="animate-fade-up animate-delay-1 grid gap-3 sm:grid-cols-3">
            {SERVICES.map(({ name, icon: Icon }) => (
              <div
                key={name}
                className="tile-hover-lift flex items-center justify-between gap-4 rounded-lg bg-white/85 px-5 py-4 text-slate-900"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-md bg-brand-800/10 p-2 text-brand-800">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="text-base font-semibold">{name}</h2>
                </div>
                <Link to={bookTarget} className="btn-primary">
                  Book
                </Link>
              </div>
            ))}
          </div>
        </div>

        <QuietSceneFooter tone="light" />
      </div>
    </section>
  );
}
