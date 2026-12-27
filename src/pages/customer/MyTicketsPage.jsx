import { Link } from 'react-router-dom';
import { Ticket } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function MyTicketsPage() {
  useDocumentTitle('My tickets');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My tickets</h1>
        <p className="mt-1 text-sm text-slate-600">
          Download your issued tickets using secure links once payment is verified.
        </p>
      </div>

      <EmptyState
        icon={Ticket}
        title="No tickets issued yet"
        description="When your payment is verified and your ticket is uploaded by the agency, it will appear here for download."
        action={
          <Link to="/customer/bookings" className="btn-secondary">
            View my bookings
          </Link>
        }
      />
    </div>
  );
}
