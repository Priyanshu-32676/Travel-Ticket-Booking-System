import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), auth: { getSession: vi.fn(), getUser: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(), mfa: { listFactors: vi.fn(), challengeAndVerify: vi.fn(), enroll: vi.fn(), unenroll: vi.fn() } } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ signOut: vi.fn(), role: 'admin', isAuthenticated: true, loading: false }) }));
import ConfirmIdentity from '../components/common/ConfirmIdentity';
import StaffGate from '../components/admin/StaffGate';
import AdminSecurityPage from '../pages/admin/AdminSecurityPage';
import { askingFetch } from '../utils/identity';
import { validatePassword } from '../utils/validators';

const APP = { id: 'f1', status: 'verified', friendly_name: 'My phone' };
const apps = (list) => db.auth.mfa.listFactors.mockResolvedValue({ data: { totp: list.filter((f) => f.status === 'verified'), all: list }, error: null });
const answers = (map) => db.rpc.mockImplementation((n, a) => Promise.resolve(typeof map[n] === 'function' ? map[n](a) : { data: map[n], error: null }));
const RPC = 'https://x.test/rest/v1/rpc/set_ride_payment_mode';
const refused = () => new Response(JSON.stringify({ message: 'CONFIRM_IDENTITY: Please confirm that it is you' }), { status: 400 });

beforeEach(() => {
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
  db.auth.getSession.mockResolvedValue({ data: { session: { access_token: 'new' } } });
  db.auth.getUser.mockResolvedValue({ data: { user: { email: 'boss@example.com' } } });
  apps([]);
});

describe('confirming that it is you', () => {
  it('asks for the password, then sends the same request again with the new sign-in', async () => {
    const net = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(refused()).mockResolvedValueOnce(new Response('{}', { status: 200 }));
    db.auth.signInWithPassword.mockResolvedValueOnce({ error: { message: 'Invalid login credentials' } }).mockResolvedValueOnce({ error: null });
    render(<ConfirmIdentity />);
    const sent = askingFetch(RPC, { method: 'POST', body: '{"p":1}', headers: { Authorization: 'Bearer old' } });
    fireEvent.change(await screen.findByLabelText('Your password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('incorrect');
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'right' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await sent).status).toBe(200);
    expect(net).toHaveBeenCalledTimes(2);
    expect(net.mock.calls[1][1]).toMatchObject({ method: 'POST', body: '{"p":1}' });
    expect(net.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer new');
    expect(screen.queryByLabelText('Your password')).not.toBeInTheDocument();
  });
  it('asks for the code when there is an app, and cancelling changes nothing', async () => {
    apps([APP]);
    const net = vi.spyOn(globalThis, 'fetch').mockResolvedValue(refused());
    render(<ConfirmIdentity />);
    const sent = askingFetch(RPC, {});
    expect(await screen.findByLabelText('Code from your authenticator app')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((await sent).status).toBe(400);
    expect(net).toHaveBeenCalledTimes(1);
  });
  it('leaves other answers and other addresses alone', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => (String(url).includes('auth') ? refused() : new Response('{"message":"FORBIDDEN"}', { status: 400 })));
    render(<ConfirmIdentity />);
    expect((await askingFetch('https://x.test/auth/v1/token', {})).status).toBe(400);
    expect((await askingFetch(RPC, {})).status).toBe(400);
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
  });
});

describe('second step for administrators', () => {
  const gate = () => render(<StaffGate><p>Admin pages</p></StaffGate>);
  it('opens at once without an app', async () => {
    answers({ my_staff_session: 'ok' }); gate();
    expect(await screen.findByText('Admin pages')).toBeInTheDocument();
  });
  it('asks for the code first', async () => {
    let state = 'second_step'; apps([APP]); answers({ my_staff_session: () => ({ data: state, error: null }) });
    db.auth.mfa.challengeAndVerify.mockImplementation(async ({ code }) => { if (code !== '123456') return { error: { message: 'x' } }; state = 'ok'; return { error: null }; });
    gate();
    const box = await screen.findByLabelText('Code from your authenticator app');
    expect(screen.queryByText('Admin pages')).not.toBeInTheDocument();
    fireEvent.change(box, { target: { value: '111 111' } }); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not right');
    fireEvent.change(box, { target: { value: '123 456' } }); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Admin pages')).toBeInTheDocument();
  });
  it('a lost phone: a recovery code opens the account again', async () => {
    let state = 'second_step'; apps([APP]);
    answers({ my_staff_session: () => ({ data: state, error: null }), use_staff_recovery_code: ({ p_code }) => { if (p_code === 'good') state = 'ok'; return { data: p_code === 'good', error: null }; } });
    gate();
    fireEvent.click(await screen.findByRole('button', { name: 'Phone lost?' }));
    for (const v of ['bad', 'good']) { fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: v } }); fireEvent.click(screen.getByRole('button', { name: 'Continue' })); if (v === 'bad') expect(await screen.findByRole('alert')).toHaveTextContent('not right'); }
    expect(await screen.findByText('Admin pages')).toBeInTheDocument();
  });
  it('the setup shows the picture and the key, and finishes with recovery codes', async () => {
    const list = []; db.auth.mfa.listFactors.mockImplementation(async () => ({ data: { totp: list, all: list } }));
    const security = { state: 'ok', required: false, super_admin: true, recovery_left: 0, sessions: [{ since: '2027-01-01T00:00:00Z', last_used: '2027-01-01T00:00:00Z', device: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', this: true }], staff: [{ name: 'Boss', second_step: false }] };
    answers({ get_staff_security: security, create_staff_recovery_codes: ['aaaaa-bbbbb'] });
    db.auth.mfa.enroll.mockResolvedValue({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf-8,x', secret: 'KEY123' } }, error: null });
    db.auth.mfa.challengeAndVerify.mockImplementation(async () => { list.push(APP); return { error: null }; });
    render(<MemoryRouter><AdminSecurityPage /></MemoryRouter>);
    expect(await screen.findByText('Chrome on Windows (this device)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make the app a rule for everybody' })).toBeDisabled(); // nobody locks everybody out
    fireEvent.click(screen.getByRole('button', { name: 'Set up now' }));
    expect(await screen.findByText('KEY123')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Enter the 6 digits/), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Switch on' }));
    const codes = (await screen.findByText('aaaaa-bbbbb')).closest('div');
    expect(within(codes).getByRole('button', { name: 'Done' })).toBeDisabled();
    fireEvent.click(within(codes).getByRole('checkbox'));
    fireEvent.click(within(codes).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('aaaaa-bbbbb')).not.toBeInTheDocument());
  });
});

it('passwords that everybody tries first are refused', () => {
  for (const bad of ['password1', 'Admin@123', '12345678', 'aaaaaaaa', 'Yatrasetu@2026', 'Yaarido@2027', 'qwerty123', 'short']) expect(validatePassword(bad), bad).not.toBe('');
  for (const good of ['correct horse battery', 'Mango-7-river', 'myadmin2026x']) expect(validatePassword(good), good).toBe('');
});
