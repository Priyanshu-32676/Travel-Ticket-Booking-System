import toast from 'react-hot-toast';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { ONLY_SUPER } from '../../components/admin/fields';
import { AskHost, Badge, Button, ask, useLoad } from '../../components/ridemate/ui';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { HOLDS, finishAccountDeletion, getAccountDeletions } from '../../services/accountService';
import { formatDate } from '../../utils/formatters';

const STATUS = { open: ['amber', 'To answer'], done: ['green', 'Deleted'], refused: ['red', 'Refused'], withdrawn: ['grey', 'Taken back'] };
export default function AdminAccountDeletionsPage() {
  useDocumentTitle('Account deletions');
  const { loading, data, error, reload } = useLoad(getAccountDeletions);
  if (loading) return <LoadingState label="Loading requests..." />;
  if (!data) return <ErrorState message={error} onRetry={reload} />;
  async function finish(r, remove) {
    const answer = await ask(remove
      ? { title: `Delete the account of ${r.name}?`, text: `${r.email}. Name, phone, e-mail, sign-in and saved data are removed for good${r.ridemate ? ', with the RideMate documents' : ''}. Bookings and payments stay as records. This cannot be undone.`, confirm: 'Delete account', danger: true }
      : { title: 'Refuse this request?', text: 'The customer reads your reason.', input: { label: 'Reason', min: 5, max: 500 }, confirm: 'Refuse', danger: true });
    if (!answer) return;
    const { data: result, error: failed } = await finishAccountDeletion(r.id, remove, remove ? null : answer);
    if (failed) toast.error(failed); else if (result.status === 'open') toast.error(`Not deleted. ${result.blocks.map((b) => HOLDS[b] ?? b).join('. ')}.`); else toast.success(remove ? 'The account is deleted.' : 'The customer is told.');
    reload();
  }
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-bold text-ink">Account deletions</h1><p className="mt-1 text-sm text-slate-600">Customers who asked to delete their account. Answer within 30 days.</p></div>
      {data.super ? null : <p className="card-surface p-4 text-sm text-slate-700">{ONLY_SUPER}</p>}
      {data.rows.length ? <ul className="space-y-4">{data.rows.map((r) => (
        <li key={r.id} className="card-surface p-5">
          <div className="flex flex-wrap items-center gap-2"><strong className="text-ink">{r.reference}</strong><Badge tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge><span className="ml-auto text-sm text-slate-600">Asked on {formatDate(r.created_at)}</span></div>
          <p className="mt-2 break-words text-sm text-ink">{r.name}{r.email ? `, ${r.email}` : ''}</p>
          <p className="mt-1 text-sm text-slate-600">{r.bookings} booking{r.bookings === 1 ? '' : 's'}{r.ridemate ? ', RideMate member' : ''}</p>
          {r.reason ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{r.reason}</p> : null}
          {r.note ? <p className="mt-2 text-sm text-slate-700">Answer: {r.note}</p> : null}
          {r.closed_at ? <p className="mt-2 text-sm text-slate-600">Closed on {formatDate(r.closed_at)}{r.closed_by ? ` by ${r.closed_by}` : ''}</p> : null}
          {r.blocks.length ? <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><p className="font-semibold">First this has to end</p><ul className="list-disc pl-5">{r.blocks.map((b) => <li key={b}>{HOLDS[b] ?? b}</li>)}</ul></div> : null}
          {r.status === 'open' && data.super ? <div className="mt-4 flex flex-wrap gap-2"><Button small variant="danger" disabled={r.blocks.length > 0} onClick={() => finish(r, true)}>Delete account</Button><Button small variant="secondary" onClick={() => finish(r, false)}>Refuse</Button></div> : null}
        </li>
      ))}</ul> : <p className="card-surface p-6 text-sm text-slate-600">No customer has asked for this.</p>}
      <AskHost />
    </div>
  );
}
