import { Link } from 'react-router-dom';
import { Bus, Plane, Train } from 'lucide-react';
import heroTrainImg from '../../assets/hero-train.webp';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const SERVICE_TILES = [
  { name: 'Train', icon: Train },
  { name: 'Flight', icon: Plane },
  { name: 'Bus', icon: Bus },
];

export default function HomePage() {
  useDocumentTitle('Home');
  const { role } = useAuth();

  const bookTicketTarget =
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

      {/* Soft dark gradient only behind left text and bottom tiles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/70 via-slate-950/30 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent"
      />

      {/* Left-aligned hero heading and primary CTA */}
      <div className="container-page relative z-10 flex flex-1 items-center py-12">
        <div className="max-w-lg">
          <h1 className="animate-fade-up text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Book your ticket
          </h1>
          <div className="animate-fade-up animate-delay-1 mt-6">
            <Link to={bookTicketTarget} className="btn-primary">
              Book a ticket
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom service tiles + quiet footer */}
      <div className="relative z-10">
        <div className="container-page pb-4">
          <div className="animate-fade-up animate-delay-2 grid gap-3 sm:grid-cols-3">
            {SERVICE_TILES.map(({ name, icon: Icon }) => (
              <div
                key={name}
                className="tile-hover-lift flex items-center gap-3 rounded-lg bg-white/85 px-5 py-4 text-slate-900"
              >
                <div className="rounded-md bg-brand-800/10 p-2 text-brand-800">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-base font-semibold">{name}</span>
              </div>
            ))}
          </div>
        </div>

        <QuietSceneFooter tone="light" />
      </div>
    </section>
  );
}
