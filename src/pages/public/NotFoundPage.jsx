import { Link, useLocation } from 'react-router-dom';
import { Home, LifeBuoy, Ticket } from 'lucide-react';
import BusScene from '../../components/layout/BusScene';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { pathname } = useLocation();
  return (
    <section className="on-dark border-b border-white/10 bg-ink text-white">
      <div className="mx-auto max-w-4xl px-4 py-12 text-center sm:px-6 sm:py-16">
        <BusScene className="mx-auto max-w-2xl" />
        <p className="mt-8 font-semibold text-glow">Error 404</p>
        <h1 className="mt-2 text-4xl font-bold sm:text-5xl">Page not found</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-slate-300">There is no page at <span className="break-all font-semibold text-white">{pathname.slice(0, 80)}</span>. The link may be old, or a letter is missing.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-glow"><Home className="h-5 w-5" aria-hidden="true" /> Go to the home page</Link>
          <Link to="/customer/bookings" className="btn-ghost-dark"><Ticket className="h-5 w-5" aria-hidden="true" /> My bookings</Link>
          <Link to="/contact" className="btn-ghost-dark"><LifeBuoy className="h-5 w-5" aria-hidden="true" /> Get help</Link>
        </div>
      </div>
    </section>
  );
}
