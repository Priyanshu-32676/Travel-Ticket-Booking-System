import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');

  return (
    <div className="container-page max-w-xl py-16">
      <div className="card-surface p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you requested could not be found or is not available.
        </p>
        <div className="mt-6">
          <Link to="/" className="btn-primary">
            Return to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
