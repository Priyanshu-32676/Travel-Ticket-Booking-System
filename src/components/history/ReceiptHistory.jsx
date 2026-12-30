import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { formatCurrency, formatIndiaDateTime } from '../../utils/formatters';
import { openReceipt } from '../payment/PaymentSuccess';

const PAGE_SIZE = 10;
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
    .select('id,receipt_number,generation_state,generated_at,payments!inner(id,amount,currency,bookings!inner(id,booking_reference,source,destination,customer_id))', { count: 'exact' })
    .not('receipt_number', 'is', null);
  if (!admin) query = query.eq('payments.bookings.customer_id', auth.user.id);
  const term = filters.search.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80);
  if (term) query = query.ilike('receipt_number', '%' + term + '%');
  if (filters.status) query = query.eq('generation_state', filters.status);
  if (filters.from) query = query.gte('generated_at', filters.from + 'T00:00:00+05:30');
  if (filters.to) {
    const end = new Date(filters.to + 'T00:00:00Z');
    end.setUTCDate(end.getUTCDate() + 1);
    query = query.lt('generated_at', end.toISOString().slice(0, 10) + 'T00:00:00+05:30');
  }
  const { data, count, error } = await query.order('generated_at', { ascending: filters.sort === 'oldest' })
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
    <button type="button" className="btn-secondary" onClick={onBack}>Back to history</button>
    <h1 className="page-heading">{admin ? 'Receipt history' : 'Your receipts'}</h1>
    <form className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e => { e.preventDefault(); setFilters({ ...draft }); setPage(1); }}>
      <label><span className="field-label">Receipt number</span><input className="field-input" value={draft.search} onChange={e => change('search', e.target.value)} /></label>
      {['from', 'to'].map(key => <label key={key}><span className="field-label">{key === 'from' ? 'From date' : 'To date'}</span>
        <input type="date" className="field-input" min={key === 'to' ? draft.from || undefined : undefined} value={draft[key]} onChange={e => change(key, e.target.value)} /></label>)}
      <label><span className="field-label">Status</span><select className="field-input" value={draft.status} onChange={e => change('status', e.target.value)}>
        <option value="">All statuses</option><option value="ready">Ready</option><option value="pending">Pending</option><option value="processing">Processing</option></select></label>
      <label><span className="field-label">Sort</span><select className="field-input" value={draft.sort} onChange={e => change('sort', e.target.value)}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
      <div className="flex items-end gap-2"><button className="btn-primary">Apply filters</button><button type="button" className="btn-secondary" onClick={() => { setDraft(empty); setFilters({ ...empty }); setPage(1); }}>Clear</button></div>
    </form>
    {!result ? <p role="status">Loading receipts…</p> : result.error ? <p role="alert">{result.error} <button className="underline" onClick={() => setRevision(v => v + 1)}>Retry</button></p>
      : !result.rows.length ? <p className="text-sm text-slate-600">No receipts match these filters.</p>
      : <div className={admin ? 'card-surface overflow-x-auto' : 'space-y-3'}>
        {admin ? <table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr>{['Receipt', 'Booking', 'Date', 'Amount', 'Actions'].map(h => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-200">{result.rows.map(r => <tr key={r.id}>
            <td className="p-3 font-semibold">{r.receipt_number}</td><td className="p-3">{r.payments.bookings.booking_reference}</td>
            <td className="p-3">{formatIndiaDateTime(r.generated_at)} IST</td><td className="p-3">{formatCurrency(r.payments.amount, r.payments.currency)}</td>
            <td className="p-3"><ReceiptActions receipt={r} admin /></td></tr>)}</tbody></table>
          : result.rows.map(r => <article key={r.id} className="card-surface space-y-3 p-4">
            <h2 className="font-semibold">{r.payments.bookings.source} → {r.payments.bookings.destination}</h2>
            <p className="text-sm text-slate-600">{r.receipt_number} · {formatIndiaDateTime(r.generated_at)} IST</p>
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
    {receipt.generation_state === 'ready' ? <>
      <button className="btn-secondary" onClick={() => openReceipt(receipt.id)}><Eye className="h-4 w-4" /> View</button>
      <button className="btn-secondary" onClick={() => openReceipt(receipt.id, true)}><Download className="h-4 w-4" /> Download</button>
    </> : <span className="text-sm text-slate-600">{'Being prepared'}</span>}
    <Link className="btn-secondary" to={(admin ? '/admin' : '/customer') + '/bookings/' + receipt.payments.bookings.id}>Booking</Link>
  </div>;
}
