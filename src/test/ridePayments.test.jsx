import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter } from 'react-router-dom';
import RideBookingForm from '../components/ridemate/RideBookingForm';
import { AskHost } from '../components/ridemate/ui';
import RidePaymentPanel from '../components/ridemate/RidePaymentPanel';
import { RideStatesPanel } from '../components/ridemate/RideAdminPanels';
import RideSettlements from '../components/ridemate/RideSettlements';
import RideSettingsPanel from '../components/ridemate/RideAdminSettings';
import RideMatePaymentsPage from '../pages/ridemate/RideMatePaymentsPage';
import { payRideShare, rideCostPaise, rideFees, shareWith } from '../services/ridePaymentService';
import * as bookings from '../services/rideBookingService';

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
vi.mock('../services/rideBookingService');
vi.mock('../components/ridemate/RideLocationSelector', () => ({ default: () => null }));

let checkout;
beforeEach(() => {
  vi.resetAllMocks();
  db.from.mockReturnValue({ select: () => ({ maybeSingle: async () => ({ data: null }) }) }); // no UPI ID saved
  db.functions.invoke.mockResolvedValue({ data: { test: 'ready', live: 'ready' }, error: null }); // which Razorpay keys work
  window.Razorpay = function Razorpay(options) { checkout = options; this.open = () => {}; };
});
const rpc = (map) => db.rpc.mockImplementation(async (name) => ({ data: map[name] ?? null, error: null }));
const share = (over) => ({ amount_paise: 25000, state: 'unpaid', enabled: true, refunded_paise: 0, ...over });
const panel = (payment, booking, onPaid) => {
  rpc({ get_ride_booking_payment: payment });
  return render(<RidePaymentPanel booking={{ id: 'b1', role: 'passenger', status: 'COMPLETED', ...booking }} onPaid={onPaid} />);
};

const FARE = { basis: 'fuel', energy: 'petrol', distance_meters: 135000, mileage: 15, price_paise: 10000, price_at: '2026-12-30T06:00:00Z', cost_paise: 90000, occupants: 1, seats: 3, average_paise: 22500, min_paise: 19200, max_paise: 25800 };

it('divides the cost between everyone in the vehicle and adds the fees like the database', () => {
  expect([1, 2, 3].map((n) => shareWith(FARE, n))).toEqual([45000, 30000, 22500]); // ₹900: 450, 300, 225
  expect(rideFees(22500, { feePercent: 20, transactionPaise: 200 })).toEqual({ platform: 4500, fixed: 200, tax: 0, total: 27200 });
  expect(rideFees(22500, { feePercent: 8, transactionPaise: 200, taxPercent: 18 })).toEqual({ platform: 1800, fixed: 200, tax: 360, total: 24860 });
  expect(rideFees(0, { feePercent: 20, transactionPaise: 200 }).total).toBe(0);
  expect(rideCostPaise({ share_paise: 22500, fee_paise: 4500, transaction_paise: 200, tax_percent: 18 }, 2)).toBe(55856);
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

  it.each(['REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'])('shows the total but takes no money while the booking is %s', async (status) => {
    panel(share(), { status });
    expect(await screen.findByText('You pay this after the ride. Nothing is charged now.')).toBeInTheDocument();
    expect(screen.getByText('₹250')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks for nothing when the ride did not take place, or while payments are switched off', async () => {
    const first = panel(share(), { status: 'CANCELLED_BY_DRIVER' });
    await screen.findByText('Nothing was charged in the app.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    first.unmount();
    panel(share({ enabled: false }));
    await screen.findByText(/Payments are paused at the moment. You can pay here when they are open again/);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says on the booking page that a sandbox payment is a test', async () => {
    panel(share({ test: true }), { status: 'COMPLETED' });
    expect(await screen.findByText(/No real money moves/)).toBeInTheDocument();
  });

  it('asks for the money first when the booking was made with payment before the ride', async () => {
    const first = panel(share({ timing: 'before' }), { status: 'CONFIRMED' });
    expect(await screen.findByRole('button', { name: 'Pay ₹250 with Razorpay' })).toBeInTheDocument();
    expect(screen.getByText(/Pay now to get your start code/)).toBeInTheDocument();
    first.unmount();
    panel(share({ timing: 'before' }), { status: 'COMPLETED' });
    await screen.findByText('Nothing was charged in the app.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks only the passenger for money', async () => {
    panel(share(), { role: 'driver' });
    await screen.findByText(/has not paid yet/i);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the passenger what the total is made of, and the driver only their share', async () => {
    const first = panel(share({ amount_paise: 24200, share_paise: 20000, platform_fee_paise: 4000, transaction_fee_paise: 200 }));
    expect(await screen.findByRole('button', { name: 'Pay ₹242 with Razorpay' })).toBeInTheDocument();
    for (const [label, amount] of [['Fuel share, for the driver', '₹200'], ['Platform fee', '₹40'], ['Fixed fee', '₹2']]) expect(screen.getByText(label).nextSibling).toHaveTextContent(amount);
    first.unmount();
    panel(share({ amount_paise: 20000, share_paise: 20000 }), { role: 'driver' });
    expect(await screen.findByText('₹200')).toBeInTheDocument();
    expect(screen.queryByText('Platform fee')).not.toBeInTheDocument();
  });

  it('shows the estimate by passengers, a lower final amount, and no button while a booking is checked', async () => {
    const ahead = panel(share({ amount_paise: 31160, share_paise: 25800, seat_paise: 25800, share_now_paise: 22500, fare: FARE }), { status: 'CONFIRMED' });
    expect(await screen.findByText('₹225', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('At most')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['1₹258₹642', '2₹258₹384', '3₹225₹225']); // never more than agreed
    expect(screen.getByText(/shares it equally/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument();
    ahead.unmount();
    const done = panel(share({ amount_paise: 27200, share_paise: 22500, agreed_paise: 25800, final: true, fare: FARE }));
    expect(await screen.findByText(/₹258 was agreed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay ₹272 with Razorpay' })).toBeInTheDocument();
    done.unmount();
    panel(share({ disputed: true }));
    expect(await screen.findByText(/We are checking this booking/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument();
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
    rpc({ get_ride_contributions: { r1: { share_paise: 20000, fee_paise: 4000, transaction_paise: 200, fare: FARE } } });
    form();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/You pay after the ride, on your booking page/)).toBeInTheDocument();
    expect(screen.getByText('At most ₹482')).toBeInTheDocument(); // two seats, transaction fee once
    for (const [label, amount] of [['Fuel share for the driver', '₹400'], ['Platform fee', '₹80'], ['Fixed fee', '₹2'], ['You pay at most', '₹482'], ['Mileage of the vehicle', '15 km'], ['Fuel cost of the journey', '₹900']]) expect(screen.getByText(label).nextSibling).toHaveTextContent(amount);
    expect(screen.getAllByText(/Toll is not included/).length).toBeGreaterThan(0);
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

const list = (...rows) => ({ super: true, count: rows.length, rows, totals: { paid: 30200, fees: 5200, refunded: 0, to_send: 25000, sent: 0 } });
const ACCOUNTS = { payments: 1, collected: 30200, refunded: 0, drivers_paid: 0, drivers_due: 25000, undecided: 0, percent_fee: 5000, fixed_fee: 200, tax: 0, gateway: 713, gateway_unknown: 0, fraud_assistance: 0, net: 4487 };
it('admin records a payout with the amount and UPI ID shown on screen', async () => {
  rpc({ get_ride_accounts: ACCOUNTS, get_ride_settlements: list({ id: 'p1', state: 'payout_due', amount_paise: 30200, fee_paise: 5200, share_paise: 25000, platform_fee_paise: 5000, transaction_fee_paise: 200, tax_paise: 0, gateway_fee_paise: 713, ride_reference: 'RM-1', payable_paise: 25000, refunded_paise: 0, payout_upi: 'de•••@okbank', payout_name: 'Dev', booking_reference: 'RB-1', driver: 'Dev', passenger: 'Anita' }) });
  render(<><RideSettlements /><AskHost /></>);
  expect((await screen.findByText('Passenger paid')).nextSibling).toHaveTextContent('₹302');
  for (const [label, amount] of [['Fuel share for the driver', '₹250'], ['Razorpay charge', '₹7.13'], ['Drivers: still to send', '₹250'], ['Left for Yaarido', '₹44.87']]) expect((await screen.findByText(label)).nextSibling).toHaveTextContent(amount);
  // The full UPI ID is opened on request, and nothing can be paid or recorded before that.
  expect(screen.queryByRole('button', { name: 'Record payout' })).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('dev@okbank');
  db.functions.invoke.mockResolvedValueOnce({ data: { upi: 'dev@okbank', ref: 'mark-1' }, error: null });
  fireEvent.click(screen.getByRole('button', { name: 'Show UPI ID' }));
  expect(await screen.findByRole('button', { name: 'Copy amount' })).toBeInTheDocument();
  expect(db.functions.invoke).toHaveBeenLastCalledWith('ridemate_private', { body: { action: 'show_upi', payment_id: 'p1' } });
  expect(screen.getByRole('link', { name: 'Pay ₹250 by UPI' })).toHaveAttribute('href', 'upi://pay?pa=dev%40okbank&pn=Dev&am=250.00&cu=INR&tn=RideMate%20RB-1');
  fireEvent.click(screen.getByRole('button', { name: 'Record payout' }));
  const box = await screen.findByRole('dialog');
  expect(box).toHaveTextContent('₹250 to dev@okbank');
  fireEvent.change(within(box).getByRole('textbox'), { target: { value: '412345678901' } });
  fireEvent.click(within(box).getByRole('button', { name: 'Record payout' }));
  await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('mark_ride_payout_done', { p_payment_id: 'p1', p_utr: '412345678901', p_paise: 25000, p_upi: 'mark-1' }));
});

it('admin cannot pay a driver while the booking is questioned', async () => {
  rpc({ get_ride_accounts: ACCOUNTS, get_ride_settlements: list({ id: 'p1', state: 'payout_due', disputed: true, amount_paise: 30200, payable_paise: 25000, payout_upi: 'dev@okbank', booking_reference: 'RB-1' }) });
  render(<><RideSettlements /><AskHost /></>);
  expect(await screen.findByText('This booking is being questioned')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /by UPI/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Record payout' })).not.toBeInTheDocument();
});

describe('my payments', () => {
  const row = (over) => ({ booking_id: 'b1', booking_reference: 'RB-1', ride_reference: 'RM-1', departure_at: '2026-12-30T06:00:00Z', from: 'Vijayawada', to: 'Hyderabad', seats: 1, state: 'unpaid', enabled: true, share_paise: 22500, ...over });
  const page = (rows, path = '/x') => { rpc({ get_my_ride_payments: rows }); return render(<MemoryRouter initialEntries={[path]}><RideMatePaymentsPage /></MemoryRouter>); };
  it('shows a passenger what is open, a receipt, and no test money in the totals', async () => {
    const fees = { driver: 'Dev', platform_fee_paise: 4500, transaction_fee_paise: 200, tax_paise: 0, amount_paise: 27200 };
    page([row(fees), row({ ...fees, booking_id: 'b2', state: 'payout_due', payment_id: 'pay_2', method: 'upi', paid_at: '2026-12-30T09:00:00Z' }), row({ ...fees, booking_id: 'b3', test: true })]);
    expect(await screen.findAllByRole('link', { name: 'Pay now' })).toHaveLength(2);
    expect(screen.getByText('To pay', { selector: 'dt' }).nextSibling).toHaveTextContent('₹272');
    fireEvent.click(screen.getByRole('button', { name: 'Receipt' }));
    const receipt = await screen.findByRole('dialog', { name: 'Payment receipt' });
    expect(within(receipt).getByText('Total paid').nextSibling).toHaveTextContent('₹272');
    expect(receipt).toHaveTextContent('pay_2');
  });
  it('shows a driver what comes back, as cost and not as income', async () => {
    page([row({ passenger: 'Anita', state: 'payout_done', payout_paise: 22500, payout_at: '2026-12-31T06:00:00Z', payout_utr: '412345678901' })], '/x?as=driver');
    expect(await screen.findByText('412345678901')).toBeInTheDocument();
    expect(screen.getByText('Sent to you', { selector: 'dt' }).nextSibling).toHaveTextContent('₹225');
    expect(screen.getByText(/not income/)).toBeInTheDocument();
    expect(db.rpc).toHaveBeenCalledWith('get_my_ride_payments', { p_role: 'driver' });
    expect(screen.queryByText(/platform fee/)).not.toBeInTheDocument();
  });
});

describe('admin settings', () => {
  const overview = { is_super_admin: true, flags: { payments_enabled: false, public_rides_enabled: true, bookings_enabled: true, payment_timing: 'after', payment_mode: 'test', fraud_assistance_max_paise: 100000, car_paise_per_km: 800, two_wheeler_paise_per_km: 250, car_fee_percent: 20, two_wheeler_fee_percent: 8, scooter_fee_percent: 8, fee_tax_percent: 0, transaction_fee_paise: 200, share_below_percent: 15, share_above_percent: 15, fuel_prices: { petrol: { paise: 10250, at: '2026-12-30T06:00:00Z' } }, mileage_limits: { car: [6, 40], two_wheeler: [20, 100], electric_car: [3, 15], electric_two_wheeler: [10, 80] } }, metrics: {}, phone_pending: [],
    regions: [{ state: 'kerala', is_enabled: true, motorcycle_enabled: false, scooter_enabled: false, car_enabled: true, updated_at: '2027-01-01' }] };
  beforeEach(() => { bookings.getRideAdminOverview.mockResolvedValue({ data: overview, error: null }); bookings.getRideCleanup.mockResolvedValue({ data: { enabled: false, jobs: [], runs: [] }, error: null }); });

  const items = [
    { key: 'payment_provider', title: 'Payment provider approval', basis: 'provider', status: 'open', needed_for: ['payments_enabled'], detail: 'Collecting for drivers.', evidence: 'A written answer.', steps: 'Write to Razorpay support.' },
    { key: 'aggregator_position', title: 'State licence', basis: 'law', status: 'open', needed_for: ['public_rides_enabled'], detail: 'Section 93.', evidence: 'The licence.', steps: 'Ask an advocate.' },
    { key: 'tax_position', title: 'Tax position', basis: 'duty', status: 'open', needed_for: [], detail: 'GST.', evidence: 'Advice.', steps: 'Ask.' }];
  const settings = () => render(<MemoryRouter><RideSettingsPanel /><AskHost /></MemoryRouter>);

  const saved = { ...overview, flags: { ...overview.flags, payment_mode: 'test' } };
  const goLive = async () => {
    fireEvent.click(await screen.findByRole('radio', { name: /^Live/ }));
    return screen.findByRole('dialog', { name: 'Turn on live payments' });
  };

  it('has one direct switch for payments, without any approval in Sandbox', async () => {
    rpc({ get_ride_compliance: { items }, get_ride_payment_testers: [] });
    bookings.setRideFeatureFlag.mockClear();
    bookings.setRideFeatureFlag.mockResolvedValue({ data: {}, error: null });
    settings();
    expect(await screen.findByRole('radio', { name: /^Sandbox/ })).toBeChecked();
    const pay = screen.getByRole('switch', { name: 'Razorpay payments' });
    expect(pay).toBeEnabled();
    fireEvent.click(pay);
    const box = await screen.findByRole('dialog', { name: 'Turn on Razorpay payments?' });
    fireEvent.click(within(box).getByRole('button', { name: 'Turn on' })); // two taps, nothing to type
    await waitFor(() => expect(bookings.setRideFeatureFlag).toHaveBeenCalledWith('payments_enabled', true, ''));
    expect(db.rpc).not.toHaveBeenCalledWith('set_ride_compliance_item', expect.anything());
  });

  it('goes live in one step, with the reason for each document, and only when all are written down', async () => {
    rpc({ get_ride_compliance: { items: items.map((i) => (i.key === 'aggregator_position' ? { ...i, status: 'documented' } : { ...i })) }, set_ride_compliance_item: { documented: true, switched_off: [] }, set_ride_payment_mode: { payment_mode: 'live' }, get_ride_payment_testers: [] });
    bookings.setRideFeatureFlag.mockClear();
    bookings.setRideFeatureFlag.mockResolvedValue({ data: {}, error: null });
    settings();
    const box = await goLive();
    for (const text of ['Collecting for drivers.', 'A written answer.', 'Write to Razorpay support.']) expect(within(box).getByText(text, { exact: false })).toBeInTheDocument();
    const inputs = within(box).getAllByRole('textbox');
    expect(inputs).toHaveLength(2); // one missing document, no question about duties
    expect(inputs[1]).not.toBeRequired(); // the note is optional
    for (const i of [inputs[0], within(box).getByRole('checkbox', { name: 'I have this document in writing' })]) expect(i).toBeRequired();
    fireEvent.change(inputs[0], { target: { value: 'Letter 12/2027' } });
    fireEvent.change(inputs[1], { target: { value: 'Razorpay support, 5 January 2027, allows it' } });
    fireEvent.click(within(box).getByRole('checkbox'));
    fireEvent.click(within(box).getByRole('button', { name: 'Save and turn on' }));
    await waitFor(() => expect(bookings.setRideFeatureFlag).toHaveBeenCalledWith('payments_enabled', true, 'Turned on with: Letter 12/2027'));
    const order = db.rpc.mock.calls.filter(([name]) => name.startsWith('set_'));
    expect(order).toEqual([
      ['set_ride_compliance_item', { p_key: 'payment_provider', p_documented: true, p_reference: 'Letter 12/2027', p_note: 'Razorpay support, 5 January 2027, allows it' }],
      ['set_ride_payment_mode', { p_mode: 'live', p_note: 'Turned on with: Letter 12/2027' }],
    ]);
  });

  it('stays in Sandbox when a document is not accepted', async () => {
    db.rpc.mockImplementation((name) => Promise.resolve(name === 'set_ride_compliance_item' ? { data: null, error: { message: 'VALIDATION_ERROR: Write the reference' } } : { data: name === 'get_ride_compliance' ? { items } : [], error: null }));
    bookings.setRideFeatureFlag.mockClear();
    settings();
    const box = await goLive();
    within(box).getAllByRole('textbox').forEach((i) => fireEvent.change(i, { target: { value: 'A text that is long enough' } }));
    within(box).getAllByRole('checkbox').forEach((i) => fireEvent.click(i));
    fireEvent.click(within(box).getByRole('button', { name: 'Save and turn on' }));
    expect(await within(box).findByRole('alert')).toHaveTextContent('Write the reference');
    expect(bookings.setRideFeatureFlag).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalledWith('set_ride_payment_mode', expect.anything());
  });

  it('shows whether the test keys work, how to add them, and who may test', async () => {
    rpc({ get_ride_payment_testers: [{ user_id: 't1', name: 'Dev', email: 'dev@example.com' }] });
    db.functions.invoke.mockResolvedValue({ data: { test: 'missing', live: 'ready' }, error: null });
    settings();
    expect(await screen.findByText('Keys missing')).toBeInTheDocument();
    expect(screen.getByText('RIDEMATE_RAZORPAY_TEST_KEY_SECRET')).toBeInTheDocument();
    expect(await screen.findByText('dev@example.com')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('E-mail of a member'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tester' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_payment_tester', { p_email: 'ana@example.com', p_on: true }));
  });

  it('asks for a document when a locked ride switch is turned on', async () => {
    bookings.getRideAdminOverview.mockResolvedValue({ data: { ...saved, flags: { ...saved.flags, public_rides_enabled: false } }, error: null });
    rpc({ get_ride_compliance: { items }, get_ride_payment_testers: [] });
    settings();
    expect(await screen.findByText(/Asks for: State licence/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'RideMate rides' }));
    expect(await screen.findByRole('dialog', { name: 'Turn on RideMate rides' })).toHaveTextContent('Section 93.');
  });

  it('warns before something is switched off that cannot be switched on again yet', async () => {
    rpc({ get_ride_compliance: { items } });
    settings();
    fireEvent.click(await screen.findByRole('switch', { name: 'RideMate rides' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('only when this is on record: State licence.');
  });

  it('changes the time of payment and the highest fraud assistance with a reason', async () => {
    rpc({});
    settings();
    expect(await screen.findByRole('radio', { name: /After the ride/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Before the ride/ }));
    const box = await screen.findByRole('dialog');
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'Decided by the owner' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_payment_timing', { p_timing: 'before', p_note: 'Decided by the owner' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change amount' }));
    fireEvent.change(screen.getByLabelText(/Highest amount for one incident/), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Decided by the owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save limit' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_fraud_maximum', { p_paise: 50000, p_note: 'Decided by the owner' }));
  });

  it('shows the settings to other reviewers, but lets them change nothing', async () => {
    bookings.getRideAdminOverview.mockResolvedValue({ data: { ...overview, is_super_admin: false }, error: null });
    rpc({});
    settings();
    expect(await screen.findByText(/Only a Super Admin can change them/)).toBeInTheDocument();
    for (const s of screen.getAllByRole('switch')) expect(s).toBeDisabled();
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument();
  });

  it('changes the platform fee with a reason', async () => {
    rpc({});
    settings();
    fireEvent.click(await screen.findByRole('button', { name: 'Change fee' }));
    fireEvent.change(screen.getByLabelText('Scooties (% of the share)'), { target: { value: '9.5' } });
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Decided by the owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save fee' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_platform_fee', { p_car: 20, p_two_wheeler: 8, p_scooter: 9.5, p_transaction_paise: 200, p_tax: 0, p_note: 'Decided by the owner' }));
  });

  it('saves only the fuel prices that changed, and the range with the mileage limits', async () => {
    rpc({});
    settings();
    expect(await screen.findByText('₹102.50')).toBeInTheDocument();
    expect(screen.getAllByText('Not set')).toHaveLength(3); // nothing is guessed
    fireEvent.click(screen.getByRole('button', { name: 'Change prices' }));
    fireEvent.change(screen.getByLabelText('Diesel, ₹ per litre'), { target: { value: '91.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save prices' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_fuel_prices', { p_prices: { diesel: 9140 }, p_note: '' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change range' }));
    fireEvent.change(screen.getByLabelText('Above the average (%)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save range' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_fare_rules', { p_limits: overview.flags.mileage_limits, p_below: 15, p_above: 10, p_note: '' }));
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
    fireEvent.change(screen.getByLabelText(/Reason \(optional\)/), { target: { value: 'Decided by the owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save 36 states' }));
    expect(bookings.setRideRegions).not.toHaveBeenCalled(); // no vehicle type chosen yet
    fireEvent.click(screen.getByRole('checkbox', { name: /Cars/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 36 states' }));
    await waitFor(() => expect(bookings.setRideRegions).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, car: true, motorcycle: false, note: 'Decided by the owner' })));
    expect(bookings.setRideRegions.mock.calls[0][0].states).toHaveLength(36);
  });
});
