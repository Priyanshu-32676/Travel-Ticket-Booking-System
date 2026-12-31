import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getCustomerDashboardData, getMyBookingDetails } from '../services/bookingService';
import { supabase } from '../lib/supabase';

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
    },
    from: vi.fn(),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    functions: {
      invoke: vi.fn(),
    },
  },
}));

function makeChain(result) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    neq: () => chain,
    is: () => chain,
    not: () => chain,
    gt: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    single: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('Phase 13D.3 Payment QR Eligibility & Dashboard Counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('counts quotation_sent, payment_pending, and payment_rejected in pendingPayments', async () => {
    vi.mocked(supabase.from).mockImplementation(() =>
      makeChain({
        data: [
          { id: '1', status: 'quotation_sent' },
          { id: '2', status: 'payment_pending' },
          { id: '3', status: 'payment_rejected' },
          { id: '4', status: 'cancelled' },
          { id: '5', status: 'ticket_issued' },
          { id: '6', status: 'refunded' },
        ],
        error: null,
      }),
    );

    const { data, error } = await getCustomerDashboardData();
    expect(error).toBeNull();
    expect(data.pendingPayments).toBe(3);
    expect(data.totalBookings).toBe(6);
  });

  it('does not request legacy collector QR images for valid or expired quotations', async () => {
    const futureIso = new Date(Date.now() + 3600 * 1000).toISOString();
    const pastIso = new Date(Date.now() - 3600 * 1000).toISOString();

    const makeFromMock = (validUntil) => (table) => {
      if (table === 'bookings') {
        return makeChain({
          data: { id: 'b-1', status: 'quotation_sent', booking_reference: 'YT-1' },
          error: null,
        });
      }
      if (table === 'quotations') {
        return makeChain({
          data: [{
            id: 'q-1',
            status: 'sent',
            valid_until: validUntil,
            collector_qr_path: 'qr/admin-1.png',
            collector_upi_id: 'yatra@upi',
            collector_account_name: 'YatraSetu',
            total_amount: 1200,
          }],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    };

    vi.mocked(supabase.from).mockImplementation(makeFromMock(futureIso));
    vi.mocked(supabase.functions.invoke).mockResolvedValue({
      data: { signedUrl: 'https://signed.example/qr.png' },
      error: null,
    });

    const validRes = await getMyBookingDetails('b-1');
    expect(validRes.error).toBeNull();
    expect(validRes.data.quotation.id).toBe('q-1');
    expect(supabase.functions.invoke).not.toHaveBeenCalled();

    vi.clearAllMocks();
    vi.mocked(supabase.from).mockImplementation(makeFromMock(pastIso));
    const expiredRes = await getMyBookingDetails('b-1');
    expect(expiredRes.error).toBeNull();
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });
});
