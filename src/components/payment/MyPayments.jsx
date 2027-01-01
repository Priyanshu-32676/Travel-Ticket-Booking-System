import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, Eye, Plane, TrainFront, WalletCards } from 'lucide-react';
import PageTop from '../look/PageTop';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import ListTools, { Facts, FoldRow, Pages } from '../common/ListTools';
import StatusBadge from '../common/StatusBadge';
import { loadPaymentHistory, PAYMENT_PAGE_SIZE } from '../../services/automatedPaymentService';
import { formatCurrency, formatDate, formatIndiaDateTime } from '../../utils/formatters';
import { openReceipt } from './PaymentSuccess';
import { PAYMENT_LABELS } from './paymentLabels';

const NONE = { search: '', status: '', from: '', to: '', sort: 'newest' };
const STATUS = [['', 'All'], ['captured', 'Paid'], ['failed', 'Failed'], ['refund_processing', 'Refund on the way'], ['refunded', 'Refunded']];
const FIELDS = [
  { name: 'sort', label: 'Order', options: [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['amount_high', 'Highest amount'], ['amount_low', 'Lowest amount']] },
  { name: 'from', label: 'From date', type: 'date' }, { name: 'to', label: 'To date', type: 'date' },
];

// What the customer paid for tickets, newest first. heading: false inside another page.
export default function MyPayments({ heading = true }) {
  const [filters, setFilters] = useState(NONE);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setResult(null);
    loadPaymentHistory({ ...filters, admin: false, page }).then((r) => { if (live) setResult(r); }).catch(() => { if (live) setResult({ error: 'Unable to load payments.' }); });
    return () => { live = false; };
  }, [filters, page, round]);
  const change = (next) => { setFilters(next); setPage(1); };
  const rows = result?.rows ?? [];
  const searching = Object.keys(NONE).some((k) => filters[k] !== NONE[k]);
  return (
    <div className="space-y-4">
      {heading ? <PageTop title="Payment history" photo="flight" /> : null}
      <ListTools label="Search your payments" placeholder="Reference or place" values={filters} none={NONE} fields={FIELDS} onApply={change}
        chips={{ label: 'Status', options: STATUS, value: filters.status, onChange: (status) => change({ ...filters, status }) }} />
      {!result ? <div role="status" aria-label="Loading your payments" className="skeleton h-56 rounded-2xl" />
        : result.error ? <ErrorState message={result.error} onRetry={() => setRound((n) => n + 1)} />
          : !rows.length ? <EmptyState icon={searching ? WalletCards : null} art={searching ? undefined : 'flight'} title={searching ? 'Nothing matches' : 'No payments yet'} description={searching ? 'Try another word or remove a filter.' : 'What you pay for a ticket appears here, with its receipt.'} action={searching ? <button type="button" className="btn-secondary" onClick={() => change(NONE)}>Clear filters</button> : <Link to="/customer/bookings" className="btn-secondary">Open my trips</Link>} />
            : <ul className="list-card">{rows.map((r) => {
              const state = r.gateway_refund_state || r.gateway_status;
              return (
                <li key={r.gateway_payment_id}>
                  <FoldRow icon={/flight/i.test(r.travel_type) ? Plane : TrainFront} title={`${r.source} to ${r.destination}`} text={`${formatDate(r.gateway_created_at)}, ${r.booking_reference}`} side={formatCurrency(r.amount_paise / 100, r.currency)}
                    badge={<StatusBadge label={PAYMENT_LABELS[state] || state} variant={state === 'captured' ? 'success' : state === 'failed' ? 'danger' : 'warning'} />}>
                    {r.gateway_refund_last_state === 'failed' ? <p className="mb-3 text-sm text-red-800">A refund attempt failed. Our team is looking at it.</p> : null}
                    <Facts rows={[['Paid on', `${formatIndiaDateTime(r.gateway_created_at)} IST`], ['Method', <span key="m" className="uppercase">{r.method || 'Unavailable'}</span>], ['Receipt', r.receipt_number || (r.generation_state ? 'Being prepared' : 'Unavailable')]]} />
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link className="trip-tool" to={`/customer/bookings/${r.booking_id}`}>View booking<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                      {r.generation_state === 'ready' ? <><button type="button" className="trip-tool" onClick={() => openReceipt(r.receipt_id, true)}><Download className="h-4 w-4" aria-hidden="true" />Receipt</button><button type="button" className="trip-tool" onClick={() => openReceipt(r.receipt_id)}><Eye className="h-4 w-4" aria-hidden="true" />View receipt</button></> : null}
                    </div>
                  </FoldRow>
                </li>
              );
            })}</ul>}
      <Pages label="Payment pages" page={page} pages={Math.ceil((result?.total || 0) / PAYMENT_PAGE_SIZE)} onChange={setPage} />
    </div>
  );
}
