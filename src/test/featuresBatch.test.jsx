import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InactivityWarningBanner from '../components/common/InactivityWarningBanner';
import PaymentInstructions from '../components/payment/PaymentInstructions';
import { AuthProvider } from '../context/AuthContext';
import { useAuth } from '../hooks/useAuth';

const mockSignOut = vi.fn().mockResolvedValue({ error: null });
const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockFrom = vi.fn();

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
      onAuthStateChange: (...args) => mockOnAuthStateChange(...args),
      signOut: (...args) => mockSignOut(...args),
    },
    from: (...args) => mockFrom(...args),
  },
}));

function AuthProbe() {
  const { isAuthenticated, sessionExpired, inactivityWarning } = useAuth();
  return (
    <div>
      <InactivityWarningBanner />
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="expired">{String(sessionExpired)}</span>
      <span data-testid="warning">{String(inactivityWarning)}</span>
    </div>
  );
}

describe('Auto logout with 14-minute warning', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.clearAllMocks();

    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'tok',
          user: { id: 'user-1', email: 'user@example.com' },
        },
      },
      error: null,
    });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: { role: 'customer' }, error: null }),
        }),
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('warns at 14 minutes, resets on Stay logged in, and logs out at 15 minutes', async () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('auth')).toHaveTextContent('true');
    expect(screen.getByTestId('warning')).toHaveTextContent('false');

    // Advance to 14 minutes -> warning appears
    await act(async () => {
      vi.advanceTimersByTime(14 * 60 * 1000);
    });
    expect(screen.getByTestId('warning')).toHaveTextContent('true');
    expect(screen.getByRole('button', { name: 'Stay logged in' })).toBeInTheDocument();

    // Click Stay logged in -> clears warning and resets timer
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stay logged in' }));
    });
    expect(screen.getByTestId('warning')).toHaveTextContent('false');
    expect(mockSignOut).not.toHaveBeenCalled();

    // Advance 14 minutes -> warning again, then 1 more minute -> auto logout
    await act(async () => {
      vi.advanceTimersByTime(14 * 60 * 1000);
    });
    expect(screen.getByTestId('warning')).toHaveTextContent('true');

    await act(async () => {
      vi.advanceTimersByTime(60 * 1000);
      await Promise.resolve();
    });
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('auth')).toHaveTextContent('false');
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
  });

  it('logs out immediately on focus/wake after sleep past 15 minutes', async () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Simulate laptop sleep by setting last activity 16 minutes in the past
    localStorage.setItem(
      'yatrasetu_last_activity_at',
      String(Date.now() - 16 * 60 * 1000)
    );

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('auth')).toHaveTextContent('false');
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
  });
});

describe('PaymentInstructions QR', () => {
  it('supports tap to enlarge and Download QR button', () => {
    render(
      <PaymentInstructions
        amount={1500}
        currency="INR"
        collectorName="City Travels"
        collectorUpiId="city@upi"
        collectorQrUrl="https://example.com/qr.png"
      />
    );

    expect(screen.getByRole('button', { name: 'Download QR' })).toBeInTheDocument();
    const enlargeBtn = screen.getByRole('button', {
      name: 'Enlarge payment QR code',
    });
    fireEvent.click(enlargeBtn);

    expect(
      screen.getByRole('dialog', { name: 'Enlarged payment QR code' })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Close enlarged QR code' })
    );
    expect(
      screen.queryByRole('dialog', { name: 'Enlarged payment QR code' })
    ).not.toBeInTheDocument();
  });
});
