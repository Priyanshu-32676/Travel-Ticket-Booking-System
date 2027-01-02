import { isSupabaseConfigured, supabase } from '../lib/supabase';

const PAGE_SIZE = 10;
const bookingFields = 'id,booking_reference,customer_id,assigned_admin_id,travel_type,source,destination,journey_date,passenger_count,status,created_at,updated_at';
const clean = value => String(value || '').replace(/[^\p{L}\p{N} .-]/gu, '').trim().slice(0, 80);
const nextDay = date => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));

export async function loadHistory({ admin = false, category = 'bookings', search = '', customer = '', from = '', to = '',
  status = '', paymentStatus = '', travelType = '', assigned = '', sort = 'newest', page = 1 }) {
  if (!isSupabaseConfigured || !supabase) return { error: 'History is unavailable.' };
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return { error: 'Please sign in again.' };
    if (admin) {
      const { data: role } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id).single();
      if (role?.role !== 'admin') return { error: 'Access denied.' };
    }
    if (category === 'activity') {
      if (!admin) return { error: 'Access denied.' };
      const { data, error } = await supabase.rpc('get_my_admin_activity', {
        p_from: dateOk(from) ? from + 'T00:00:00+05:30' : null,
        p_until: dateOk(to) ? nextDay(to) + 'T00:00:00+05:30' : null,
        p_offset: (page - 1) * PAGE_SIZE, p_limit: PAGE_SIZE,
      });
      return error ? { error: 'Unable to load activity logs. Check the history setup.' }
        : { rows: data || [], total: Number(data?.[0]?.total_count || 0) };
    }

    let bookingIds = null;
    if (admin && (clean(search) || clean(customer))) {
      let customerIds;
      if (clean(customer)) {
        const { data, error } = await supabase.from('profiles').select('id').ilike('full_name', '%' + clean(customer) + '%');
        if (error) throw error;
        customerIds = (data || []).map(p => p.id);
        if (!customerIds.length) return { rows: [], total: 0 };
      }
      let lookup = supabase.from('bookings').select('id');
      if (clean(search)) lookup = lookup.ilike('booking_reference', '%' + clean(search) + '%');
      if (customerIds) lookup = lookup.in('customer_id', customerIds);
      const { data, error } = await lookup;
      if (error) throw error;
      bookingIds = (data || []).map(b => b.id);
      if (!bookingIds.length) return { rows: [], total: 0 };
    }

    const payment = ['payments', 'failed'].includes(category);
    const ticket = category === 'tickets';
    const booking = !payment && !ticket;
    let query = booking
      ? supabase.from('bookings').select(bookingFields, { count: 'exact' })
      : payment
        ? supabase.from('payments').select('id,booking_id,amount,currency,utr_number,status,created_at,bookings!inner(' + bookingFields + ')', { count: 'exact' })
        : supabase.from('tickets').select('id,booking_id,ticket_number,uploaded_at,bookings!inner(' + bookingFields + ')', { count: 'exact' });
    if (!admin) query = query.eq(booking ? 'customer_id' : 'bookings.customer_id', auth.user.id);
    if (bookingIds) query = query.in(booking ? 'id' : 'booking_id', bookingIds);
    if (!admin && clean(search)) {
      const pattern = '%' + clean(search) + '%';
      query = query.or('booking_reference.ilike.' + pattern + ',destination.ilike.' + pattern,
        booking ? undefined : { referencedTable: 'bookings' });
    }
    const field = key => booking ? key : 'bookings.' + key;
    if (travelType) query = query.eq(field('travel_type'), travelType[0].toUpperCase() + travelType.slice(1).toLowerCase());
    if (status) query = query.eq(field('status'), status);
    if (payment && paymentStatus) query = query.eq('status', paymentStatus);
    if (category === 'failed') query = query.eq('status', 'rejected');
    if (category === 'cancelled') query = query.eq('status', 'cancelled');
    if (category === 'completed') {
      const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      query = query.eq('status', 'confirmed').lt('journey_date', today);
    }
    if (admin && assigned === 'mine') query = query.eq(field('assigned_admin_id'), auth.user.id);
    if (admin && assigned === 'unassigned') query = query.is(field('assigned_admin_id'), null);
    const dateField = payment ? 'created_at' : ticket ? 'uploaded_at' : 'journey_date';
    if (dateOk(from)) query = query.gte(dateField, from + (booking ? '' : 'T00:00:00+05:30'));
    if (dateOk(to)) query = booking ? query.lte(dateField, to) : query.lt(dateField, nextDay(to) + 'T00:00:00+05:30');
    const offset = (page - 1) * PAGE_SIZE;
    const { data, count, error } = await query.order(dateField, { ascending: sort === 'oldest' }).range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const raw = data || [];
    let names = {};
    if (admin && raw.length) {
      const ids = [...new Set(raw.flatMap(r => {
        const b = booking ? r : r.bookings;
        return [b?.customer_id, b?.assigned_admin_id].filter(Boolean);
      }))];
      const { data: profiles } = await supabase.from('profiles').select('id,full_name').in('id', ids);
      names = Object.fromEntries((profiles || []).map(p => [p.id, p.full_name]));
    }
    return { total: count || 0, rows: raw.map(r => {
      const b = booking ? r : r.bookings;
      return { id: r.id, bookingId: b.id, reference: b.booking_reference, source: b.source, destination: b.destination,
        journeyDate: b.journey_date, travelType: b.travel_type, passengers: b.passenger_count, status: b.status,
        createdAt: b.created_at, updatedAt: b.updated_at, customerName: names[b.customer_id],
        adminName: names[b.assigned_admin_id] || (b.assigned_admin_id ? 'Assigned' : 'Unassigned'),
        paymentStatus: payment ? r.status : null, amount: payment ? r.amount : null, currency: payment ? r.currency : null,
        transaction: payment ? r.utr_number : null, ticketNumber: ticket ? r.ticket_number : null,
        eventDate: payment ? r.created_at : ticket ? r.uploaded_at : b.journey_date };
    }) };
  } catch { return { error: 'Unable to load history. Please try again.' }; }
}

export const historyPageSize = PAGE_SIZE;
