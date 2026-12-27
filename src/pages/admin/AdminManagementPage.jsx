import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ShieldCheck } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import StatusBadge from '../../components/common/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  listAdminInvitations,
  sendAdminInvitation,
} from '../../services/adminService';
import { formatDateTime } from '../../utils/formatters';
import { isValidEmail } from '../../utils/validators';

export default function AdminManagementPage() {
  useDocumentTitle('Admin management');

  const [email, setEmail] = useState('');
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function loadInvitations() {
    setLoading(true);
    setError('');
    const result = await listAdminInvitations();
    if (result.error) {
      setError(result.error);
      setInvitations([]);
    } else {
      setInvitations(result.data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadInvitations();
  }, []);

  async function handleInvite(e) {
    e.preventDefault();
    if (!isValidEmail(email)) {
      toast.error('Enter a valid email address.');
      return;
    }

    setSending(true);
    const { error: inviteError } = await sendAdminInvitation(email.trim());
    setSending(false);

    if (inviteError) {
      toast.error(inviteError);
      return;
    }

    toast.success('Admin invitation sent.');
    setEmail('');
    loadInvitations();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin management</h1>
        <p className="mt-1 text-sm text-slate-600">
          Invite authorised admins. Public admin registration is disabled.
        </p>
      </div>

      <form onSubmit={handleInvite} className="card-surface flex flex-wrap items-end gap-3 p-6">
        <div className="min-w-[240px] flex-1">
          <label htmlFor="invite-admin-email" className="field-label">
            Admin email address <span aria-hidden="true">*</span>
          </label>
          <input
            id="invite-admin-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="colleague@example.com"
            className="field-input"
          />
        </div>
        <button type="submit" disabled={sending} className="btn-primary">
          {sending ? 'Sending...' : 'Send invitation'}
        </button>
      </form>

      {loading ? <LoadingState label="Loading invitations..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadInvitations} />
      ) : null}
      {!loading && !error && invitations.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No admin invitations"
          description="Sent admin invitations will appear here."
        />
      ) : null}

      {!loading && !error && invitations.length > 0 ? (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">Email</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Invited at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invitations.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {inv.email}
                  </td>
                  <td className="px-4 py-3">
                    {inv.status ? <StatusBadge label={inv.status} /> : null}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDateTime(inv.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
