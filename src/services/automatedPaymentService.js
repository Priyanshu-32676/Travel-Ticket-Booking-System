import { supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export const PAYMENT_PAGE_SIZE = 15;

// Older deployments can still display their recorded payments before the
// automated-receipts migration is installed. RLS remains in force.
async function loadRecordedPayments({ admin, search, status, from, to, sort, page }) {
  const { data: { user } = {}, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: 'Please sign in again to view payments.' };
  if (admin) {
    const { data: role, error } = await supabase.from('user_roles').select('role').eq('user_id', user.id).single();
    if (error || role?.role !== 'admin') return { error: 'You do not have permission to view these payments.' };
  }
  const states = { captured: 'verified' };
  if (status && !states[status]) return { rows: [], total: 0, limited: true };
  let query = supabase.from('payments').select(
    'id,booking_id,customer_id,amount,currency,status,created_at,bookings!fk_payments_booking_customer!inner(booking_reference,source,destination,travel_type)',
    { count: 'exact' }
  );
  if (!admin) query = query.eq('customer_id', user.id);
  if (status) query = query.eq('status', states[status]);
  const term = String(search || '').replace(/[^\p{L}\p{N} .-]/gu, '').trim().slice(0, 80);
  if (term) {
    const pattern = '%' + term + '%';
    query = query.or(`booking_reference.ilike.${pattern},source.ilike.${pattern},destination.ilike.${pattern}`,
      { referencedTable: 'bookings' });
  }
  if (from) query = query.gte('created_at', from + 'T00:00:00+05:30');
  if (to) query = query.lte('created_at', to + 'T23:59:59.999+05:30');
  const offset = (Math.max(1, page) - 1) * PAYMENT_PAGE_SIZE;
  query = query.order(sort === 'amount_high' || sort === 'amount_low' ? 'amount' : 'created_at',
    { ascending: sort === 'oldest' || sort === 'amount_low' }).range(offset, offset + PAYMENT_PAGE_SIZE - 1);
  const { data, error, count } = await query;
  if (error) return { error: 'Unable to load recorded payments. Please try again.' };
  let names = new Map();
  if (admin && data?.length) {
    const { data: profiles } = await supabase.from('profiles').select('id,full_name').in('id', [...new Set(data.map(p => p.customer_id))]);
    names = new Map((profiles || []).map(p => [p.id, p.full_name]));
  }
  return { limited: true, total: count || 0, rows: (data || []).map(p => ({
    gateway_payment_id: p.id, order_id: null, booking_id: p.booking_id, ...p.bookings,
    customer_name: names.get(p.customer_id), amount_paise: Math.round(Number(p.amount) * 100), currency: p.currency,
    gateway_status: p.status, gateway_created_at: p.created_at,
  })) };
}

export async function loadPaymentHistory({ admin = false, search = '', status = '', from = '', to = '', sort = 'newest', page = 1 } = {}) {
  if (!supabase) return { error: 'Payment history is unavailable.' };
  const { data, error } = await supabase.rpc('payment_history', {
    p_admin: admin, p_search: search, p_status: status, p_from: from || null,
    p_to: to || null, p_sort: sort, p_page: page,
  });
  if (error && ['PGRST202', '42883'].includes(error.code)) {
    try { return await loadRecordedPayments({ admin, search, status, from, to, sort, page }); }
    catch { return { error: 'Unable to load recorded payments. Please try again.' }; }
  }
  return error ? { error: toFriendlyError(error, 'Unable to load payment history. Please try again.') } : { rows: data?.rows || [], total: data?.total || 0 };
}

export async function loadPaymentMetrics() {
  if (!supabase) return { error: 'Payment monitoring is unavailable.' };
  const { data, error } = await supabase.rpc('payment_monitoring');
  return error ? { error: toFriendlyError(error) } : { data };
}
