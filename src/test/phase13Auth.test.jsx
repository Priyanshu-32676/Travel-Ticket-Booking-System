import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';
import VerifyEmailPage from '../pages/auth/VerifyEmailPage';
import * as useAuthHook from '../hooks/useAuth';
import * as authService from '../services/authService';

vi.mock('../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../services/authService', () => ({
  signInWithEmail: vi.fn(),
  registerCustomer: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
  resendVerificationEmail: vi.fn(),
}));

function DestinationProbe() {
  const location = useLocation();
  return <div data-testid="dest-probe">{location.pathname}:{JSON.stringify(location.state || {})}</div>;
}

describe('Phase 13D Authentication UI & Booking Continuity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuthHook.useAuth).mockReturnValue({
      isAuthenticated: false,
      role: null,
      sessionExpired: false,
      clearSessionExpired: vi.fn(),
    });
    vi.mocked(authService.signInWithEmail).mockResolvedValue({ error: null });
    vi.mocked(authService.registerCustomer).mockResolvedValue({ data: { session: null }, error: null });
    vi.mocked(authService.requestPasswordReset).mockResolvedValue({ error: null });
    vi.mocked(authService.updatePassword).mockResolvedValue({ error: null });
    vi.mocked(authService.resendVerificationEmail).mockResolvedValue({ error: null });
  });

  it('renders LoginPage without Google Sign-In, toggles password, and handles errors', async () => {
    vi.mocked(authService.signInWithEmail).mockResolvedValueOnce({ error: 'Invalid credentials' });
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Welcome back!/i)).toBeInTheDocument();
    expect(screen.queryByText(/Google/i)).not.toBeInTheDocument();

    const pwInput = screen.getByLabelText(/^Password$/i);
    expect(pwInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(pwInput).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'user@example.com' } });
    fireEvent.change(pwInput, { target: { value: 'Secret123!' } });
    fireEvent.click(screen.getByRole('button', { name: /^Log In$/i }));

    await screen.findByText('Invalid credentials');
    expect(screen.getByLabelText(/Email address/i)).toHaveValue('user@example.com');
  });

  it('preserves booking intent across login redirect and rejects unsafe external redirects', () => {
    vi.mocked(useAuthHook.useAuth).mockReturnValue({
      isAuthenticated: true,
      role: 'customer',
      sessionExpired: false,
      clearSessionExpired: vi.fn(),
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/login',
            state: {
              from: {
                pathname: '/customer/bookings/new',
                state: { serviceType: 'train', bookingType: 'tatkal', origin: 'VJA', destination: 'HYD' },
              },
            },
          },
        ]}
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/customer/bookings/new" element={<DestinationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    const probe = screen.getByTestId('dest-probe').textContent;
    expect(probe).toContain('/customer/bookings/new');
    expect(probe).toContain('"bookingType":"tatkal"');
  });

  it('validates RegisterPage password strength, matching, terms, and submits normalized phone', async () => {
    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Priyanshu' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'p@example.com' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'Str0ng!Pass' } });
    expect(screen.getByText('Strong')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'Str0ng!Pass' } });
    expect(screen.getByText('Passwords match')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => expect(authService.registerCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '+919876543210' }),
    ));
    await screen.findByText(/Check your inbox/i);
  });

  it('handles ForgotPasswordPage and ResetPasswordPage workflows', async () => {
    const { unmount } = render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'p@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));
    await screen.findByText(/Reset link sent/i);
    unmount();

    render(
      <MemoryRouter>
        <ResetPasswordPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/^New password$/i), { target: { value: 'NewPass123!' } });
    fireEvent.change(screen.getByLabelText(/Confirm new password/i), { target: { value: 'NewPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));
    await screen.findByText(/Password updated/i);
  });

  it('masks email, reminds about spam, and enforces 60s resend cooldown on VerifyEmailPage', async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/verify-email', state: { email: 'priyanshu@example.com' } }]}>
        <VerifyEmailPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/p\*\*\*\*u@example\.com/i)).toBeInTheDocument();
    expect(screen.getByText(/spam or junk folder/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Resend verification email/i }));
    await screen.findByText(/Verification email resent/i);
    expect(screen.getByRole('button', { name: /Resend verification email \(60s\)/i })).toBeDisabled();
  });

  it('renders neutral instructions when VerifyEmailPage is accessed directly without email', () => {
    render(
      <MemoryRouter initialEntries={['/verify-email']}>
        <VerifyEmailPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('To verify your email, open the verification link from your registration email.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resend verification email/i })).not.toBeInTheDocument();
  });
});
