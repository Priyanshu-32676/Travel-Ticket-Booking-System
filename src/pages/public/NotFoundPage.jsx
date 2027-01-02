import { Link, useLocation } from 'react-router-dom';
import { Home, LifeBuoy, Ticket } from 'lucide-react';
import Landscape from '../../components/look/Landscape';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

// The road ends here: the whole page is the picture.
export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { pathname } = useLocation();
  return (
    <section className="v-lost on-dark">
      <Landscape type="bus" sky="night" moving />
      <div className="v-lost-words">
        <p className="v-lost-code" aria-hidden="true">404</p>
        <p className="sr-only">Error 404</p>
        <h1 className="v-h1 !text-white">Page not found</h1>
        <p className="mx-auto mt-4 max-w-xl text-slate-200 sm:text-lg">There is no page at <span className="break-all font-semibold text-white">{pathname.slice(0, 80)}</span>. The link may be old, or a letter is missing.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-glow"><Home className="h-5 w-5" aria-hidden="true" /> Go to the home page</Link>
          <Link to="/customer/bookings" className="btn-ghost-dark"><Ticket className="h-5 w-5" aria-hidden="true" /> My trips</Link>
          <Link to="/contact" className="btn-ghost-dark"><LifeBuoy className="h-5 w-5" aria-hidden="true" /> Get help</Link>
        </div>
      </div>
    </section>
  );
}
