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
    <section className="relative flex min-h-[calc(100dvh-65px)] flex-col justify-between overflow-hidden bg-slate-50 lg:h-[calc(100dvh-65px)]">
      {/* Left half on desktop, top on mobile — front of train clearly visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative h-64 w-full shrink-0 sm:h-80 lg:absolute lg:inset-y-0 lg:left-0 lg:h-full lg:w-[56%]"
      >
        <img
          src={heroTrainImg}
          alt="Passenger train crossing a bridge through hills"
          width={1600}
          height={900}
          loading="eager"
          className="h-full w-full object-cover object-[28%_58%]"
        />
        {/* Soft fade into #f8fafc (bg-slate-50) */}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-50 via-slate-50/50 to-transparent lg:hidden" />
        <div className="hidden lg:block lg:absolute lg:inset-y-0 lg:right-0 lg:w-48 lg:bg-gradient-to-l lg:from-slate-50 lg:via-slate-50/75 lg:to-transparent" />
      </div>

      {/* Right half on desktop, below image on mobile */}
      <div className="container-page relative z-10 flex flex-1 items-center py-8 lg:justify-end lg:py-0">
        <div className="w-full lg:w-[44%] lg:pl-8">
          <h1 className="animate-fade-up text-2xl font-bold text-slate-900 sm:text-3xl">
            Our services
          </h1>

          <ul className="mt-6 space-y-3">
            {SERVICES.map(({ name, icon: Icon }, idx) => (
              <li
                key={name}
                className={`animate-fade-up tile-hover-lift flex items-center justify-between gap-4 rounded-lg bg-white px-5 py-4 text-slate-900 shadow-sm animate-delay-${
                  idx + 1
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-md bg-brand-50 p-2 text-brand-800">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="text-base font-semibold">{name}</span>
                </div>
                <Link to={bookTarget} className="btn-primary">
                  Book
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <QuietSceneFooter tone="dark" />
    </section>
  );
}
