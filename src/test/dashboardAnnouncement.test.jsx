import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAnnouncementForm from '../components/announcements/AdminAnnouncementForm';
import CustomerAnnouncement from '../components/announcements/CustomerAnnouncement';

const { getAnnouncement, setAnnouncement } = vi.hoisted(() => ({
  getAnnouncement: vi.fn(),
  setAnnouncement: vi.fn(),
}));

vi.mock('../services/announcementService', () => ({
  getDashboardAnnouncement: getAnnouncement,
  setDashboardAnnouncement: setAnnouncement,
}));

describe('dashboard announcements', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getAnnouncement.mockResolvedValue({ data: { message: 'Service update' }, error: null });
    setAnnouncement.mockResolvedValue({ error: null });
  });

  it('publishes and removes the shared message', async () => {
    render(<AdminAnnouncementForm />);
    const field = screen.getByLabelText('Message');
    await waitFor(() => expect(field).toHaveValue('Service update'));
    fireEvent.change(field, { target: { value: '  New timetable  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish message' }));
    await waitFor(() => expect(setAnnouncement).toHaveBeenCalledWith('  New timetable  '));
    await screen.findByText('Announcement published.');
    fireEvent.click(screen.getByRole('button', { name: 'Remove message' }));
    await screen.findByText('Announcement removed.');
    expect(setAnnouncement).toHaveBeenLastCalledWith('');
  });

  it('shows a save error without replacing the published message', async () => {
    setAnnouncement.mockResolvedValue({ error: 'Unable to save' });
    render(<AdminAnnouncementForm />);
    const field = screen.getByLabelText('Message');
    await waitFor(() => expect(field).toHaveValue('Service update'));
    fireEvent.change(field, { target: { value: 'New message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish message' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save');
    expect(field).toHaveValue('New message');
  });

  it('displays the customer announcement and lets the customer pause it', async () => {
    render(<CustomerAnnouncement />);
    const pause = await screen.findByRole('button', { name: 'Pause announcement' });
    expect(screen.getByRole('region', { name: 'Customer announcement' })).toHaveTextContent('Service update');
    fireEvent.click(pause);
    expect(screen.getByRole('button', { name: 'Play announcement' })).toBeInTheDocument();
  });
});
