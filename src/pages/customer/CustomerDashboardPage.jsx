import { Link } from 'react-router-dom';
import { FileText, PlusCircle } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function CustomerDashboardPage() {
  useDocumentTitle('Dashboard');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Overview of your booking requests, pending payments, and issued tickets.
          </p>
        </div>
        <Link to="/customer/bookings/new" className="btn-primary">
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>New booking</span>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total bookings
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">0</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Pending requests
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">0</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Confirmed bookings
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">0</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Pending payments
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">0</p>
        </div>
      </div>

      <EmptyState
        icon={FileText}
        title="No recent booking activity"
        description="Start a new booking request to receive a quotation from the agency."
        action={
          <Link to="/customer/bookings/new" className="btn-primary">
            Send booking request
          </Link>
        }
      />
    </div>
  );
}
