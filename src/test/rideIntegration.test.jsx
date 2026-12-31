import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CustomerLayout from '../components/layout/CustomerLayout';
import RideMateLayout from '../components/ridemate/RideMateLayout';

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
        <Route path="/ridemate" element={<RideMateLayout landing />} />
      </Routes>
    </MemoryRouter>,
  );
  const sidebar = async () => within(await screen.findByRole('navigation', { name: 'Customer navigation' }));
  expect(within(screen.getByRole('navigation', { name: 'Main places' })).getByRole('link', { name: 'RideMate' })).toHaveAttribute('href', '/customer/ridemate');
  fireEvent.click((await sidebar()).getByRole('link', { name: 'RideMate' }));
  expect(screen.queryByText('Log in')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /menu|navigation/i }));
  fireEvent.click(await screen.findByRole('link', { name: 'Back to YatraSetu' }));
  expect((await sidebar()).getByRole('link', { name: 'RideMate' })).toHaveAttribute('href', '/ridemate');
});
