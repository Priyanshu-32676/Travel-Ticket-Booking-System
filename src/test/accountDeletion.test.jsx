import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DeleteAccount from '../components/account/DeleteAccount';
import AdminAccountDeletionsPage from '../pages/admin/AdminAccountDeletionsPage';
import DeleteAccountPage from '../pages/public/DeleteAccountPage';
import * as service from '../services/accountService';

const auth = vi.hoisted(() => ({ user: null, role: null, loading: false }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('../hooks/useAgencySettings', () => ({ useAgencySettings: () => ({ settings: { email: 'help@example.com' } }) }));
vi.mock('../services/accountService', async (load) => ({ ...await load(), getMyAccountDeletion: vi.fn(), requestAccountDeletion: vi.fn(), withdrawAccountDeletion: vi.fn(), getAccountDeletions: vi.fn(), finishAccountDeletion: vi.fn() }));
const row = (r) => ({ id: 'd1', reference: 'DEL-0A1B2C3D', status: 'open', created_at: '2027-01-01T06:00:00Z', name: 'Ana Sample', email: 'ana@example.com', bookings: 2, ridemate: true, blocks: [], reason: null, note: null, ...r });
const show = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);
beforeEach(() => { vi.clearAllMocks(); Object.assign(auth, { user: null, role: null }); });

describe('deleting an account', () => {
  it('explains it to everybody, also without an account', () => {
    show(<DeleteAccountPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Delete your .+ account/);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
    expect(screen.getByRole('heading', { name: 'What we have to keep' })).toBeInTheDocument();
    expect(service.getMyAccountDeletion).not.toHaveBeenCalled();
  });
  it('asks before it sends the request', async () => {
    service.getMyAccountDeletion.mockResolvedValue({ data: null, error: null });
    service.requestAccountDeletion.mockResolvedValue({ data: row(), error: null });
    show(<DeleteAccount />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep my account' }, { timeout: 5000 }));
    expect(service.requestAccountDeletion).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Why do you want to leave/), { target: { value: ' I moved ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(service.requestAccountDeletion).toHaveBeenCalledWith('I moved'));
  });
  it('says what has to end first, and the request can be taken back', async () => {
    service.getMyAccountDeletion.mockResolvedValue({ data: row({ blocks: ['trip', 'refund'] }), error: null });
    service.withdrawAccountDeletion.mockResolvedValue({ data: row({ status: 'withdrawn' }), error: null });
    show(<DeleteAccount />);
    expect(await screen.findByText('A trip is still ahead')).toBeInTheDocument();
    expect(screen.getByText('A refund is still open')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Take the request back' }));
    await waitFor(() => expect(service.withdrawAccountDeletion).toHaveBeenCalled());
  });
  it('lets only a Super Admin finish it, and not while something is open', async () => {
    service.getAccountDeletions.mockResolvedValue({ data: { super: false, rows: [row()] }, error: null });
    const { unmount } = show(<AdminAccountDeletionsPage />);
    expect(await screen.findByText(/Only a Super Admin/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
    unmount();
    service.getAccountDeletions.mockResolvedValue({ data: { super: true, rows: [row({ id: 'd2', blocks: ['ride'] }), row()] }, error: null });
    service.finishAccountDeletion.mockResolvedValue({ data: { status: 'done' }, error: null });
    show(<AdminAccountDeletionsPage />);
    const [held, free] = await screen.findAllByRole('button', { name: 'Delete account' });
    expect(held).toBeDisabled();
    fireEvent.click(free);
    expect(await screen.findByText(/This cannot be undone/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete account' }).at(-1));
    await waitFor(() => expect(service.finishAccountDeletion).toHaveBeenCalledWith('d1', true, null));
  });
});
