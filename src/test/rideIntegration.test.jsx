import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CustomerLayout from '../components/layout/CustomerLayout';
import RideMateNavbar from '../components/ridemate/RideMateNavbar';

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, role: 'customer', user: { email: 'test@example.test' } }),
}));
vi.mock('../services/notificationService', () => ({
  listNotifications: async () => ({ unreadCount: 0 }),
}));

afterEach(() => vi.unstubAllEnvs());

it('links the signed-in customer sidebar to RideMate and back to the dashboard', async () => {
  vi.stubEnv('VITE_RIDEMATE_ENABLED', 'true');
  render(
    <MemoryRouter initialEntries={['/customer']}>
      <Routes>
        <Route path="/customer" element={<CustomerLayout />} />
        <Route path="/ridemate" element={<RideMateNavbar />} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('link', { name: 'RideMate' }));
  expect(screen.queryByText('Login')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }));
  expect(await screen.findByRole('link', { name: 'RideMate' })).toHaveAttribute('href', '/ridemate');
});
