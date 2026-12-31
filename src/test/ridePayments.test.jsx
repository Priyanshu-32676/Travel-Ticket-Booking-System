import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter } from 'react-router-dom';
import RideBookingForm from '../components/ridemate/RideBookingForm';
import { AskHost } from '../components/ridemate/ui';
import RidePaymentPanel from '../components/ridemate/RidePaymentPanel';
import { RidePaymentsPanel, RideSettingsPanel, RideStatesPanel } from '../components/ridemate/RideAdminPanels';
import { maxContributionRupees, payRideShare } from '../services/ridePaymentService';
import * as bookings from '../services/rideBookingService';

const db = vi.hoisted(() => ({ rpc: vi.fn(), functions: { invoke: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
vi.mock('../services/rideBookingService');
vi.mock('../components/ridemate/RideLocationSelector', () => ({ default: () => null }));

let checkout;
beforeEach(() => {
  vi.resetAllMocks();
  window.Razorpay = function Razorpay(options) { checkout = options; this.open = () => {}; };
});
const rpc = (map) => db.rpc.mockImplementation(async (name) => ({ data: map[name] ?? null, error: null }));
const share = (over) => ({ amount_paise: 25000, state: 'unpaid', enabled: true, refunded_paise: 0, ...over });
const panel = (payment, booking, onPaid) => {
  rpc({ get_ride_booking_payment: payment });
  return render(<RidePaymentPanel booking={{ id: 'b1', role: 'passenger', status: 'CONFIRMED', ...booking }} onPaid={onPaid} />);
};

it('divides the running cost between everyone in the vehicle', () => {
  const settings = { car_paise_per_km: 800, two_wheeler_paise_per_km: 250 };
  expect(maxContributionRupees({ settings, vehicleType: 'sedan', distanceMeters: 100000, occupants: 1, seats: 3 })).toBe(200);
  expect(maxContributionRupees({ settings, vehicleType: 'scooter', distanceMeters: 20000, occupants: 1, seats: 1 })).toBe(25);
  expect(maxContributionRupees({ settings, vehicleType: 'sedan', distanceMeters: null, occupants: 1, seats: 3 })).toBe(0);
});

describe('booking page', () => {
  it('opens Razorpay with the server order and reports paid only after the server check', async () => {
    const onPaid = vi.fn();
    db.functions.invoke.mockResolvedValueOnce({ data: { key_id: 'k', order_id: 'order_1', amount: 25000, currency: 'INR', reference: 'RB-1' } })
      .mockResolvedValueOnce({ data: { status: 'paid' } });
    panel(share(), {}, onPaid);
    const pay = await screen.findByRole('button', { name: 'Pay ₹250 with Razorpay' });
    tickAll(() => pay);
    fireEvent.click(pay);
    await waitFor(() => expect(checkout?.order_id).toBe('order_1'));
    expect(onPaid).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledWith('accept_ride_policies', expect.objectContaining({ p_context: 'payment', p_subject_id: 'b1' }));
    await act(() => checkout.handler({ razorpay_payment_id: 'pay_1', razorpay_signature: 's' }));
    expect(db.functions.invoke).toHaveBeenLastCalledWith('ridemate_payment', { body: { action: 'verify', id: 'b1', razorpay_payment_id: 'pay_1', razorpay_signature: 's' } });
    await waitFor(() => expect(onPaid).toHaveBeenCalled());
  });

  it('opens no payment when the confirmation could not be saved', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'POLICY_CHANGED: The policies have changed. Load this page again' } });
    expect((await payRideShare('b1')).error).toMatch(/policies have changed/);
    expect(db.functions.invoke).not.toHaveBeenCalled();
  });

  it('never says a payment failed when only the check failed', async () => {
    rpc({});
    db.functions.invoke.mockResolvedValueOnce({ data: { order_id: 'order_1' } }).mockResolvedValueOnce({ data: null, error: { context: {} } });
    const result = payRideShare('b1');
    await waitFor(() => expect(checkout?.order_id).toBe('order_1'));
    checkout.handler({ razorpay_payment_id: 'pay_1', razorpay_signature: 's' });
    checkout.modal.ondismiss();
    expect(await result).toEqual({ status: 'pending' });
  });

  it('asks for money only from the passenger, and only after the driver accepts', async () => {
    const first = panel(share(), { status: 'REQUESTED' });
    await screen.findByText(/only after the driver accepts/i);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    first.unmount();
    panel(share(), { role: 'driver' });
    await screen.findByText(/has not paid yet/i);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the passenger what the total is made of, and the driver only their share', async () => {
    const first = panel(share({ amount_paise: 24200, share_paise: 20000, platform_fee_paise: 4000, transaction_fee_paise: 200 }));
    expect(await screen.findByRole('button', { name: 'Pay ₹242 with Razorpay' })).toBeInTheDocument();
    for (const [label, amount] of [['Petrol and toll share, for the driver', '₹200'], ['Platform fee', '₹40'], ['Transaction fee', '₹2']]) expect(screen.getByText(label).nextSibling).toHaveTextContent(amount);
    first.unmount();
    panel(share({ amount_paise: 20000, share_paise: 20000 }), { role: 'driver' });
    expect(await screen.findByText('₹200')).toBeInTheDocument();
    expect(screen.queryByText('Platform fee')).not.toBeInTheDocument();
  });

  it('shows nothing for a free ride', async () => {
    const { container } = panel(share({ amount_paise: 0 }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('seat request', () => {
  const form = () => render(<MemoryRouter><RideBookingForm ride={{ id: 'r1', vehicle_type: 'sedan', remaining_seats: 3 }} initial={{ requiredSeats: 2, pickup: { displayName: 'A', latitude: 16.5, longitude: 80.6 }, destination: { displayName: 'B', latitude: 17.2, longitude: 79.2 } }} /></MemoryRouter>);
  it('shows the most a passenger can be asked to pay before they book', async () => {
    bookings.getRideFlags.mockResolvedValue({ bookings_enabled: true });
    rpc({ get_ride_contributions: { r1: { share_paise: 20000, fee_paise: 4000, transaction_paise: 200 } } });
    form();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('At most ₹482')).toBeInTheDocument(); // two seats, transaction fee once
    expect(screen.getByText(/₹400 petrol and toll share for the driver, ₹80 platform fee and ₹2 transaction fee/)).toBeInTheDocument();
    expect(bookings.requestRideBooking).not.toHaveBeenCalled();
  });
  it('does not allow booking when the cost could not be loaded', async () => {
    bookings.getRideFlags.mockResolvedValue({ bookings_enabled: true });
    db.rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    form();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not check what this ride costs');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

it('admin records a payout with the amount and UPI ID shown on screen', async () => {
  rpc({ get_ride_admin_payments: [{ id: 'p1', state: 'payout_due', amount_paise: 30200, fee_paise: 5200, payable_paise: 25000, refunded_paise: 0, payout_upi: 'dev@okbank', payout_name: 'Dev', booking_reference: 'RB-1', driver: 'Dev', passenger: 'Anita' }] });
  render(<><RidePaymentsPanel /><AskHost /></>);
  expect(await screen.findByText('Passenger paid ₹302, including ₹52 fees for YatraSetu')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pay ₹250 by UPI' })).toHaveAttribute('href', 'upi://pay?pa=dev%40okbank&pn=Dev&am=250.00&cu=INR&tn=RideMate%20RB-1');
  fireEvent.click(screen.getByRole('button', { name: 'Record payout' }));
  const box = await screen.findByRole('dialog');
  expect(box).toHaveTextContent('₹250 to dev@okbank');
  fireEvent.change(within(box).getByRole('textbox'), { target: { value: '412345678901' } });
  fireEvent.click(within(box).getByRole('button', { name: 'Record payout' }));
  await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('mark_ride_payout_done', { p_payment_id: 'p1', p_utr: '412345678901', p_paise: 25000, p_upi: 'dev@okbank' }));
});

describe('admin settings', () => {
  const overview = { flags: { payments_enabled: false, car_paise_per_km: 800, two_wheeler_paise_per_km: 250, car_fee_percent: 20, two_wheeler_fee_percent: 8, transaction_fee_paise: 200 }, metrics: {}, phone_pending: [],
    regions: [{ state: 'kerala', is_enabled: true, motorcycle_enabled: false, scooter_enabled: false, car_enabled: true, updated_at: '2027-01-01' }] };
  beforeEach(() => { bookings.getRideAdminOverview.mockResolvedValue({ data: overview, error: null }); bookings.getRideCleanup.mockResolvedValue({ data: { enabled: false, jobs: [], runs: [] }, error: null }); });

  it('changes the platform fee with a reason', async () => {
    rpc({});
    render(<RideSettingsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change fee' }));
    fireEvent.change(screen.getByLabelText('Two-wheelers (% of the share)'), { target: { value: '9.5' } });
    fireEvent.change(screen.getByLabelText('Who approved this, and why?'), { target: { value: 'Decided by the owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save fee' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_platform_fee', { p_car: 20, p_two_wheeler: 9.5, p_transaction_paise: 200, p_note: 'Decided by the owner' }));
  });

  it('lists every state and changes one or all of them', async () => {
    bookings.setRideRegions.mockResolvedValue({ data: {}, error: null });
    render(<RideStatesPanel />);
    expect(await screen.findByText('1 of 36')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Kerala' }));
    expect(screen.getByRole('checkbox', { name: /Cars/ })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Select all India' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change 36 selected' }));
    fireEvent.change(screen.getByLabelText(/Legal basis or approval/), { target: { value: 'Decided by the owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save 36 states' }));
    expect(bookings.setRideRegions).not.toHaveBeenCalled(); // no vehicle type chosen yet
    fireEvent.click(screen.getByRole('checkbox', { name: /Cars/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 36 states' }));
    await waitFor(() => expect(bookings.setRideRegions).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, car: true, motorcycle: false, note: 'Decided by the owner' })));
    expect(bookings.setRideRegions.mock.calls[0][0].states).toHaveLength(36);
  });
});
