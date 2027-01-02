import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('../services/rideMemberService', () => ({ eraseRideMember: vi.fn() }));
import RideAdminErase from '../components/ridemate/RideAdminErase';
import { AskHost } from '../components/ridemate/ui';
import { eraseRideMember } from '../services/rideMemberService';

const show = () => { const onDone = vi.fn(); render(<><RideAdminErase userId="u1" name="Dev" onDone={onDone} /><AskHost /></>); fireEvent.click(screen.getByRole('button', { name: 'Delete personal data' })); return onDone; };
beforeEach(() => vi.clearAllMocks());

it('says what stops a deletion and deletes nothing', async () => {
  eraseRideMember.mockResolvedValue({ data: { done: false, blocks: ['payment', 'case'], files: 2, name_kept_until: null }, error: null });
  show();
  expect(await screen.findByText('A payment, payout or refund is open')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(eraseRideMember).toHaveBeenCalledTimes(1);
});

const LATER = new Date().getFullYear() + 2; // a date within this year is written without its year
it('shows what goes and what stays, and deletes only after a reason', async () => {
  eraseRideMember.mockResolvedValueOnce({ data: { done: false, blocks: [], files: 3, name_kept_until: `${LATER}-11-20` }, error: null }).mockResolvedValueOnce({ data: { done: true, blocks: [], files: 3 }, error: null });
  const onDone = show();
  expect(await screen.findByText(new RegExp(`3 pictures.*stay until .*${LATER}.*cannot be undone`))).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete for good' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'YR-12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(eraseRideMember).toHaveBeenLastCalledWith('u1', 'YR-12', true);
});
