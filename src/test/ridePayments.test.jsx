import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter } from 'react-router-dom';
import RideBookingForm from '../components/ridemate/RideBookingForm';
import { AskHost } from '../components/ridemate/ui';
import RidePaymentPanel from '../components/ridemate/RidePaymentPanel';
import { RidePaymentsPanel, RideStatesPanel } from '../components/ridemate/RideAdminPanels';
import RideSettingsPanel from '../components/ridemate/RideAdminSettings';
import { maxContributionRupees, payRideShare } from '../services/ridePaymentService';
import * as bookings from '../services/rideBookingService';

const db = vi.hoisted(() => ({ rpc: vi.fn(), functions: { invoke: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
vi.mock('../services/rideBookingService');
vi.mock('../components/ridemate/RideLocationSelector', () => ({ default: () => null }));

let checkout;
beforeEach(() => {
  vi.resetAllMocks();
  db.functions.invoke.mockResolvedValue({ data: { test: 'ready', live: 'ready' }, error: null }); // which Razorpay keys work
  window.Razorpay = function Razorpay(options) { checkout = options; this.open = () => {}; };
});
const rpc = (map) => db.rpc.mockImplementation(async (name) => ({ data: map[name] ?? null, error: null }));
const share = (over) => ({ amount_paise: 25000, state: 'unpaid', enabled: true, refunded_paise: 0, ...over });
const panel = (payment, booking, onPaid) => {
  rpc({ get_ride_booking_payment: payment });
  return render(<RidePaymentPanel booking={{ id: 'b1', role: 'passenger', status: 'COMPLETED', ...booking }} onPaid={onPaid} />);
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
    expect(screen.getByText(/You pay after the ride, on your booking page/)).toBeInTheDocument();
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
  const overview = { is_super_admin: true, flags: { payments_enabled: false, bookings_enabled: true, payment_timing: 'after', payment_mode: 'test', fraud_assistance_max_paise: 100000, car_paise_per_km: 800, two_wheeler_paise_per_km: 250, car_fee_percent: 20, two_wheeler_fee_percent: 8, transaction_fee_paise: 200 }, metrics: {}, phone_pending: [],
    regions: [{ state: 'kerala', is_enabled: true, motorcycle_enabled: false, scooter_enabled: false, car_enabled: true, updated_at: '2027-01-01' }] };
  beforeEach(() => { bookings.getRideAdminOverview.mockResolvedValue({ data: overview, error: null }); bookings.getRideCleanup.mockResolvedValue({ data: { enabled: false, jobs: [], runs: [] }, error: null }); });

  const items = [
    { key: 'payment_provider', title: 'Payment provider approval', basis: 'provider', status: 'open', needed_for: ['payments_enabled'], detail: 'Collecting for drivers.', evidence: 'A written answer.', steps: 'Write to Razorpay support.' },
    { key: 'aggregator_position', title: 'State licence', basis: 'law', status: 'open', needed_for: ['bookings_enabled'], detail: 'Section 93.', evidence: 'The licence.', steps: 'Ask an advocate.' },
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
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'Decided by the owner' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(bookings.setRideFeatureFlag).toHaveBeenCalledWith('payments_enabled', true, 'Decided by the owner'));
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
    for (const i of [...inputs, within(box).getByRole('checkbox', { name: 'I have this document in writing' })]) expect(i).toBeRequired();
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
    bookings.getRideAdminOverview.mockResolvedValue({ data: { ...saved, flags: { ...saved.flags, bookings_enabled: false } }, error: null });
    rpc({ get_ride_compliance: { items }, get_ride_payment_testers: [] });
    settings();
    expect(await screen.findByText(/Asks for: State licence/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Seat bookings' }));
    expect(await screen.findByRole('dialog', { name: 'Turn on Seat bookings' })).toHaveTextContent('Section 93.');
  });

  it('warns before something is switched off that cannot be switched on again yet', async () => {
    rpc({ get_ride_compliance: { items } });
    settings();
    fireEvent.click(await screen.findByRole('switch', { name: 'Seat bookings' }));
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
    fireEvent.change(screen.getByLabelText('Who approved this, and why?'), { target: { value: 'Decided by the owner' } });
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
