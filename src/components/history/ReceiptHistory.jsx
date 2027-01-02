import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { formatCurrency, formatIndiaDateTime } from '../../utils/formatters';
import ListTools from '../common/ListTools';
import SignedReceiptActions from './SignedReceiptActions';

const PAGE_SIZE = 10;
const FIELDS = [
  { name: 'sort', label: 'Order', options: [['newest', 'Newest first'], ['oldest', 'Oldest first']] },
  { name: 'from', label: 'From date', type: 'date' }, { name: 'to', label: 'To date', type: 'date' },
];
const empty = { search: '', from: '', to: '', status: '', sort: 'newest' };

async function fetchReceipts(admin, filters, page) {
  if (!supabase) return { error: 'Receipts are unavailable.' };
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: 'Please sign in again.' };
  if (admin) {
    const { data: role } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id).single();
    if (role?.role !== 'admin') return { error: 'Access denied.' };
  }
  let query = supabase.from('payment_receipts')
    .select('id,receipt_number,generation_state,generated_at,uploaded_at,file_path,payments!inner(id,amount,currency,utr_number,bookings!inner(id,booking_reference,source,destination,customer_id))', { count: 'exact' })
    .or('receipt_number.not.is.null,file_path.not.is.null');
  if (!admin) query = query.eq('payments.bookings.customer_id', auth.user.id);
  const term = filters.search.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80);
  if (term) query = query.ilike('receipt_number', '%' + term + '%');
  if (filters.status === 'ready') query = query.or('generation_state.eq.ready,and(generation_state.is.null,file_path.not.is.null)');
  else if (filters.status) query = query.eq('generation_state', filters.status);
  const dates = [];
  if (filters.from) dates.push(['gte',filters.from + 'T00:00:00+05:30']);
  if (filters.to) {
    const end = new Date(filters.to + 'T00:00:00Z');
    end.setUTCDate(end.getUTCDate() + 1);
    dates.push(['lt',end.toISOString().slice(0, 10) + 'T00:00:00+05:30']);
  }
  if (dates.length) {
    const clauses = col => dates.map(([op,value]) => col + '.' + op + '.' + value).join(',');
    query = query.or('and(' + clauses('generated_at') + '),and(generated_at.is.null,' + clauses('uploaded_at') + ')');
  }
  const { data, count, error } = await query.order('generated_at', { ascending: filters.sort === 'oldest', nullsFirst:false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  return error ? { error: 'Unable to load receipts.' } : { rows: data || [], total: count || 0 };
}

export default function ReceiptHistory({ admin = false, onBack }) {
  const [draft, setDraft] = useState(empty);
  const [filters, setFilters] = useState(empty);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(null);
    fetchReceipts(admin, filters, page).then(r => { if (active) setResult(r); })
      .catch(() => { if (active) setResult({ error: 'Unable to load receipts.' }); });
    return () => { active = false; };
  }, [admin, filters, page, revision]);
  const change = (key, value) => setDraft(d => ({ ...d, [key]: value }));
  return <section className="space-y-4">
    {admin ? <><button type="button" className="btn-secondary" onClick={onBack}>Back to history</button><h1 className="page-heading">Receipt history</h1></>
      : <ListTools label="Search by receipt number" placeholder="Receipt number" values={filters} none={empty} fields={FIELDS} onApply={next => { setFilters(next); setPage(1); }} />}
    {admin && <form className="a-filter card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e => { e.preventDefault(); setFilters({ ...draft }); setPage(1); }}>
      <label><span className="field-label">Receipt number</span><input className="field-input" value={draft.search} onChange={e => change('search', e.target.value)} /></label>
      {['from', 'to'].map(key => <label key={key}><span className="field-label">{key === 'from' ? 'From date' : 'To date'}</span>
        <input type="date" className="field-input" min={key === 'to' ? draft.from || undefined : undefined} value={draft[key]} onChange={e => change(key, e.target.value)} /></label>)}
      <label><span className="field-label">Status</span><select className="field-input" value={draft.status} onChange={e => change('status', e.target.value)}>
        <option value="">All statuses</option><option value="ready">Ready</option><option value="pending">Pending</option><option value="processing">Processing</option></select></label>
      <label><span className="field-label">Sort</span><select className="field-input" value={draft.sort} onChange={e => change('sort', e.target.value)}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
      <div className="flex items-end gap-2"><button className="btn-primary">Apply filters</button><button type="button" className="btn-secondary" onClick={() => { setDraft(empty); setFilters({ ...empty }); setPage(1); }}>Clear</button></div>
    </form>}
    {!result ? <p role="status">Loading receipts…</p> : result.error ? <p role="alert">{result.error} <button className="underline" onClick={() => setRevision(v => v + 1)}>Retry</button></p>
      : !result.rows.length ? <p className="text-sm text-slate-600">No receipts match these filters.</p>
      : <div className={admin ? 'card-surface overflow-x-auto' : 'space-y-3'}>
        {admin ? <table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr>{['Receipt', 'Booking', 'Date', 'Amount', 'Actions'].map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-200">{result.rows.map(r => <tr key={r.id}>
            <td className="p-3 font-semibold">{r.receipt_number || 'Legacy receipt'}<span className="block text-xs font-normal text-slate-600">{r.payments.utr_number}</span></td><td className="p-3">{r.payments.bookings.booking_reference}</td>
            <td className="p-3">{formatIndiaDateTime(r.generated_at || r.uploaded_at)} IST</td><td className="p-3">{formatCurrency(r.payments.amount, r.payments.currency)}</td>
            <td className="p-3"><ReceiptActions receipt={r} admin /></td></tr>)}</tbody></table>
          : result.rows.map(r => <article key={r.id} className="card-surface space-y-3 p-4">
            <h2 className="font-semibold">{r.payments.bookings.source} → {r.payments.bookings.destination}</h2>
            <p className="text-sm text-slate-600">{r.receipt_number || 'Legacy receipt'} · {formatIndiaDateTime(r.generated_at || r.uploaded_at)} IST</p>
            <p className="font-semibold">{formatCurrency(r.payments.amount, r.payments.currency)}</p><ReceiptActions receipt={r} />
          </article>)}
      </div>}
    {result?.total > 0 && <nav aria-label="Receipt pages" className="flex items-center justify-between gap-2 text-sm">
      <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-4 w-4" /> Previous</button>
      <span>Page {page} of {Math.ceil(result.total / PAGE_SIZE)}</span>
      <button className="btn-secondary" disabled={page * PAGE_SIZE >= result.total} onClick={() => setPage(p => p + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
    </nav>}
  </section>;
}

function ReceiptActions({ receipt, admin = false }) {
  return <div className="flex flex-wrap gap-2">
    <SignedReceiptActions receipt={receipt} admin={admin} />
    <Link className="btn-secondary" to={(admin ? '/admin' : '/customer') + '/bookings/' + receipt.payments.bookings.id}>Booking</Link>
  </div>;
}
