import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { tickAll } from './tickAll';
import { AskHost } from '../components/ridemate/ui';
import RidePaymentPanel from '../components/ridemate/RidePaymentPanel';
import RideContributionFields from '../components/ridemate/RideContributionFields';
import RideSettlements from '../components/ridemate/RideSettlements';
import RideMatePaymentsPage from '../pages/ridemate/RideMatePaymentsPage';
import { countsForDriver, driverTotals, shareUpiLink } from '../services/ridePaymentService';
import { rideTrip } from '../services/tripService';

// The fee in the app first, the share straight to the driver after the ride.
const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));

let checkout, answers;
beforeEach(() => {
  vi.resetAllMocks();
  window.Razorpay = function Razorpay(options) { checkout = options; this.open = () => {}; };
  db.rpc.mockImplementation(async (name) => ({ data: answers[name] ?? null, error: null }));
  db.from.mockReturnValue({ select: () => ({ maybeSingle: async () => ({ data: { account_name: 'Dev Kumar', upi_hint: 'de•••@okbank', shown_to_passengers_at: '2027-01-01' } }) }) });
});
const ACCOUNT = { upi: 'dev.kumar@okbank', name: 'Dev Kumar', paise: 15000, reference: 'RB-1', test: false };
const pay = (over) => ({ amount_paise: 3200, share_paise: 15000, platform_fee_paise: 3000, transaction_fee_paise: 200, state: 'unpaid', enabled: true, timing: 'direct', share_state: null, ...over });
const panel = (payment, booking) => {
  answers = { get_ride_booking_payment: payment };
  return render(<MemoryRouter><RidePaymentPanel booking={{ id: 'b1', role: 'passenger', status: 'COMPLETED', ...booking }} /><AskHost /></MemoryRouter>);
};
const confirm = async (name) => fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));

describe('before the ride', () => {
  it('asks the passenger for the fee alone, and says what the driver gets later', async () => {
    db.functions.invoke.mockResolvedValue({ data: { key_id: 'k', order_id: 'order_1', amount: 3200, currency: 'INR', reference: 'RB-1' } });
    panel(pay(), { status: 'CONFIRMED' });
    const button = await screen.findByRole('button', { name: 'Pay ₹32 with Razorpay' });
    expect(screen.getByText(/After the ride you pay ₹150 to your driver by UPI/)).toBeInTheDocument();
    expect(screen.queryByText('Fuel share, for the driver')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show QR code' })).not.toBeInTheDocument();
    tickAll(() => button);
    fireEvent.click(button);
    await waitFor(() => expect(checkout?.description).toBe('Ride RB-1: platform fee'));
  });
  it('tells the driver that nothing has to be collected yet', async () => {
    panel(pay({ amount_paise: 15000, state: 'paid' }), { role: 'driver', status: 'CONFIRMED' });
    expect(await screen.findByText(/has paid our fee. After the ride they pay your share straight to you/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('after the ride', () => {
  it('shows the passenger the QR code, and tells the driver only after a second question', async () => {
    db.functions.invoke.mockResolvedValue({ data: ACCOUNT });
    panel(pay({ state: 'fee_kept', share_state: 'due' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show QR code' }));
    expect(await screen.findByRole('img', { name: 'UPI QR code for ₹150 to Dev Kumar' })).toBeInTheDocument();
    expect(db.functions.invoke).toHaveBeenCalledWith('ridemate_private', { body: { action: 'share_upi', booking_id: 'b1' } });
    expect(screen.getByRole('link', { name: 'Open UPI app' })).toHaveAttribute('href', 'upi://pay?pa=dev.kumar%40okbank&pn=Dev%20Kumar&am=150.00&cu=INR&tn=RideMate%20RB-1');
    fireEvent.click(screen.getByRole('button', { name: 'I have paid' }));
    expect(db.rpc).not.toHaveBeenCalledWith('mark_ride_share_sent', expect.anything());
    answers.get_ride_booking_payment = pay({ state: 'fee_kept', share_state: 'sent' });
    await confirm('Yes, I have paid');
    expect(await screen.findByText(/waiting for your driver to confirm it. Please do not pay again/)).toBeInTheDocument();
    expect(db.rpc).toHaveBeenCalledWith('mark_ride_share_sent', { p_booking_id: 'b1' });
    expect(screen.queryByRole('button', { name: 'Show QR code' })).not.toBeInTheDocument();
  });
  it('gives out no UPI ID in the Sandbox', async () => {
    db.functions.invoke.mockResolvedValue({ data: { name: 'Dev Kumar', paise: 15000, reference: 'RB-1', test: true } });
    panel(pay({ state: 'fee_kept', share_state: 'due', test: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show QR code' }));
    expect(await screen.findByText(/no real UPI ID is shown/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open UPI app' })).not.toBeInTheDocument();
  });
  it('lets the driver confirm the money, or say that it is missing', async () => {
    const first = panel(pay({ amount_paise: 15000, state: 'fee_kept', share_state: 'due' }), { role: 'driver' });
    expect(await screen.findByRole('button', { name: 'Show my QR code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Not received' })).not.toBeInTheDocument(); // nobody said that it was sent
    first.unmount();
    panel(pay({ amount_paise: 15000, state: 'fee_kept', share_state: 'sent' }), { role: 'driver' });
    fireEvent.click(await screen.findByRole('button', { name: 'Not received' }));
    await confirm('It has not arrived');
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('answer_ride_share', { p_booking_id: 'b1', p_received: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Money received' }));
    answers.get_ride_booking_payment = pay({ amount_paise: 15000, state: 'fee_kept', share_state: 'received' });
    await confirm('Yes, it has arrived');
    expect(await screen.findByText('You have received ₹150')).toBeInTheDocument();
    expect(db.rpc).toHaveBeenCalledWith('answer_ride_share', { p_booking_id: 'b1', p_received: true });
  });
  it('asks for nothing while a booking is checked or when nobody travelled', async () => {
    const first = panel(pay({ state: 'fee_kept', share_state: 'due', disputed: true }));
    expect(await screen.findByText(/Wait for the decision before you pay or answer/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    first.unmount();
    panel(pay({ state: 'refund_due' }), { status: 'CANCELLED_BY_DRIVER' });
    expect(await screen.findByText(/will refund you/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Pay your driver' })).not.toBeInTheDocument();
  });
});

describe('lists and books', () => {
  const row = (over) => ({ booking_id: 'b1', booking_reference: 'RB-1', ride_reference: 'RM-1', from: 'A', to: 'B', departure_at: '2027-01-01T05:00:00Z', driver: 'Dev', passenger: 'Anita', payment_id: 'pay_1', enabled: true, seats: 1, ...pay({ state: 'fee_kept', share_state: 'due' }), ...over });
  it('counts a share for the driver only when somebody owes it or confirmed it', () => {
    const rows = [row(), row({ share_state: 'sent' }), row({ share_state: 'received', payout_paise: 15000 }), row({ state: 'paid', share_state: null }), row({ share_state: null }), row({ state: 'on_hold', share_state: null }), row({ state: 'refunded', share_state: null })];
    expect(rows.map(countsForDriver)).toEqual([true, true, true, true, false, false, false]);
    expect(driverTotals(rows).map(([, v]) => v)).toEqual([45000, 0, 15000]);
  });
  it('reminds of a share in My trips, also while payments in the app are paused', () => {
    const b = { id: 'b1', status: 'COMPLETED', departure_at: '2027-01-01T05:00:00Z', vehicle_type: 'sedan' };
    expect([rideTrip(b, row({ enabled: false })).need, rideTrip(b, row({ share_state: 'sent' })).need, rideTrip(b, row({ disputed: true })).need]).toEqual(['pay', null, null]);
  });
  it('shows what is open, and a receipt for the fee alone', async () => {
    answers = { get_my_ride_payments: [row()] };
    render(<MemoryRouter><RideMatePaymentsPage /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Pay driver ₹150' })).toHaveAttribute('href', '/customer/ridemate/bookings/b1');
    expect(screen.getByText('To pay').nextSibling).toHaveTextContent('₹150');
    fireEvent.click(screen.getByRole('button', { name: 'Receipt' }));
    const sheet = await screen.findByRole('dialog');
    expect(sheet).toHaveTextContent(/Total paid₹32/);
    expect(sheet).toHaveTextContent(/₹150 is not part of this receipt/);
  });
  it('lets a driver stop showing the UPI ID', async () => {
    answers = { get_my_ride_payments: [row({ share_state: 'sent' })], show_ride_upi_to_passengers: { shown: false } };
    render(<MemoryRouter initialEntries={['/?as=driver']}><RideMatePaymentsPage /><AskHost /></MemoryRouter>);
    expect(await screen.findByText('Did it arrive? Please answer')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Stop showing it' }));
    await confirm('Stop showing');
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('show_ride_upi_to_passengers', { p_on: false }));
  });
  it('offers the office to keep or return the fee of a no-show, never to pay the driver', async () => {
    const p = { id: 'p1', booking_reference: 'RB-1', ride_reference: 'RM-1', driver: 'Dev', passenger: 'Anita', departure_at: '2027-01-01T05:00:00Z', state: 'on_hold', amount_paise: 3200, share_paise: 0, direct_paise: 15000, share_state: null, payable_paise: 0, platform_fee_paise: 3000, transaction_fee_paise: 200, tax_paise: 0, returns: [] };
    answers = { get_ride_settlements: { rows: [p], count: 1, totals: { paid: 3200, fees: 0, refunded: 0, to_send: 0, sent: 0 }, super: true }, resolve_ride_payment: {} };
    render(<><RideSettlements /><AskHost /></>);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep the fee' }));
    expect(screen.queryByRole('button', { name: 'Pay driver' })).not.toBeInTheDocument();
    fireEvent.change(within(await screen.findByRole('dialog')).getByRole('textbox'), { target: { value: 'Did not come' } });
    await confirm('Keep the fee');
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('resolve_ride_payment', { p_payment_id: 'p1', p_state: 'fee_kept', p_note: 'Did not come' }));
  });
});

it('asks the driver to agree before the UPI ID is shown to anybody', () => {
  const fare = { basis: 'fuel', energy: 'petrol', distance_meters: 90000, mileage: 15, price_paise: 10000, cost_paise: 60000, occupants: 1, seats: 3, average_paise: 15000, min_paise: 12800, max_paise: 17200, fee_percent: 20, transaction_paise: 200, tax_percent: 0, timing: 'direct' };
  const change = vi.fn();
  render(<RideContributionFields vehicle={{ id: 'v1' }} fare={fare} open value={150} onChange={() => {}} payout={{ upi: '', name: 'Dev Kumar', saved: 'de•••@okbank', shown: false }} onPayoutChange={change} />);
  const box = screen.getByRole('checkbox', { name: /My passengers may see this UPI ID/ });
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ shown: true }));
  expect(shareUpiLink({ ...ACCOUNT, paise: 15050 })).toContain('am=150.50');
});
