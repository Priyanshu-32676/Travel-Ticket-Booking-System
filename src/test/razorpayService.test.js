import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { functions: { invoke } },
}));

import { openRazorpayCheckout } from '../services/razorpayService';

describe('Razorpay checkout', () => {
  let options;
  let events;
  let open;

  beforeEach(() => {
    events = {};
    open = vi.fn();
    window.Razorpay = class {
      constructor(config) { options = config; }
      on(name, callback) { events[name] = callback; }
      open() { open(); }
    };
    invoke.mockResolvedValueOnce({ data: { key_id: 'rzp_test_example', order_id: 'order_1', amount: 100, currency: 'INR' } });
  });

  afterEach(() => {
    delete window.Razorpay;
    invoke.mockReset();
  });

  it('opens the server order and sends the success response for verification', async () => {
    const onResult = vi.fn();
    const onDismiss = vi.fn();
    const onFailure = vi.fn();
    await openRazorpayCheckout({ bookingId: 'b1', quotationId: 'q1', onResult, onDismiss, onFailure });
    expect(invoke).toHaveBeenCalledWith('create_razorpay_order', { body: { booking_id: 'b1', quotation_id: 'q1' } });
    expect(options.order_id).toBe('order_1');
    expect(open).toHaveBeenCalledOnce();
    events['payment.failed']({ error: { description: 'Declined' } });
    expect(onFailure).toHaveBeenCalledWith('Declined');
    options.modal.ondismiss();
    expect(onDismiss).toHaveBeenCalledOnce();
    invoke.mockResolvedValueOnce({ data: { status: 'payment_verified' } });
    const response = { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'signature' };
    await options.handler(response);
    expect(invoke).toHaveBeenLastCalledWith('verify_razorpay_payment', { body: response });
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it('reports verification failure without marking the payment verified', async () => {
    const onResult = vi.fn();
    await openRazorpayCheckout({ bookingId: 'b1', quotationId: 'q1', onResult, onDismiss: vi.fn() });
    invoke.mockResolvedValueOnce({ error: new Error('Verification failed') });
    await options.handler({});
    expect(onResult).toHaveBeenCalledWith(false);
  });
});
