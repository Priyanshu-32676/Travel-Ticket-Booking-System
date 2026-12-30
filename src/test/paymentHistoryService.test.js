import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPaymentHistory } from '../services/automatedPaymentService';

const { client, query } = vi.hoisted(() => {
  const query = {};
  for (const method of ['select', 'eq', 'or', 'gte', 'lte', 'order', 'range']) query[method] = vi.fn(() => query);
  return { query, client: { rpc: vi.fn(), from: vi.fn(() => query), auth: { getUser: vi.fn() } } };
});
vi.mock('../lib/supabase', () => ({ supabase: client }));

describe('payment history service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.auth.getUser.mockResolvedValue({ data: { user: { id: 'customer-1' } } });
    delete query.then;
  });
  it('uses the automated history when available', async () => {
    client.rpc.mockResolvedValue({ data: { rows: [{ gateway_payment_id: 'pay_1' }], total: 1 } });
    expect(await loadPaymentHistory({ status: 'captured' })).toEqual({ rows: [{ gateway_payment_id: 'pay_1' }], total: 1 });
    expect(client.from).not.toHaveBeenCalled();
  });
  it('shows only the signed-in customer’s recorded payments when the RPC is missing', async () => {
    client.rpc.mockResolvedValue({ error: { code: 'PGRST202' } });
    query.then = resolve => resolve({ data: [{ id: 'p1', booking_id: 'b1', amount: 10, currency: 'INR',
      status: 'verified', created_at: '2027-01-01', bookings: { booking_reference: 'REF' } }], count: 1 });
    const result = await loadPaymentHistory({ status: 'captured' });
    expect(query.eq).toHaveBeenCalledWith('customer_id', 'customer-1');
    expect(query.eq).toHaveBeenCalledWith('status', 'verified');
    expect(result).toMatchObject({ limited: true, total: 1, rows: [{ booking_reference: 'REF', amount_paise: 1000 }] });
  });
  it('does not bypass permission errors', async () => {
    client.rpc.mockResolvedValue({ error: { message: 'FORBIDDEN_ROLE' } });
    expect((await loadPaymentHistory()).error).toMatch(/permission/);
    expect(client.from).not.toHaveBeenCalled();
  });
});
