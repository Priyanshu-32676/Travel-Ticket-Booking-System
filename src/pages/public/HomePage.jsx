import { Link } from 'react-router-dom';
import heroTrainImg from '../../assets/hero-train.webp';
import QuietSceneFooter from '../../components/layout/QuietSceneFooter';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function HomePage() {
  useDocumentTitle('Home');
  const { role } = useAuth();

  const bookTicketTarget =
    role === 'admin' ? '/admin/bookings' : '/customer/bookings/new';

  return (
    <section className="relative flex min-h-[calc(100dvh-65px)] flex-col justify-between overflow-hidden bg-slate-900 lg:h-[calc(100dvh-65px)]">
      <img
        src={heroTrainImg}
        alt="Passenger train crossing a bridge through hills"
        width={1600}
        height={900}
        loading="eager"
        className="animate-hero-zoom absolute inset-0 h-full w-full object-cover object-[55%_55%]"
      />

      {/* Soft dark gradient on the left for readable foreground copy */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/80 via-slate-950/45 to-transparent"
      />

      <div className="container-page relative z-10 flex flex-1 items-center py-12">
        <div className="max-w-xl">
          <h1 className="animate-fade-up text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Your journey starts here
          </h1>
          <p className="animate-fade-up animate-delay-1 mt-3 text-base text-slate-200 sm:text-lg">
            Tatkal and Normal train tickets, made easy
          </p>
          <p className="animate-fade-up animate-delay-2 mt-3 border-l-2 border-action-500 pl-3 text-sm font-medium text-action-400 sm:text-base">
            Quick Tatkal assistance at a low service charge
          </p>
          <div className="animate-fade-up animate-delay-3 mt-7">
            <Link to={bookTicketTarget} className="btn-primary">
              Book a ticket
            </Link>
          </div>
        </div>
      </div>

      <QuietSceneFooter tone="light" />
    </section>
  );
}
