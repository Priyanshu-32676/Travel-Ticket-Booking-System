import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
  },
}));
import RideFeatureGuard from '../components/ridemate/RideFeatureGuard';
import RideMateLandingPage from '../pages/ridemate/RideMateLandingPage';
import RideMateJoinPage from '../pages/ridemate/RideMateJoinPage';
import { validateRideDocumentFile } from '../services/rideDocumentService';

describe('Phase 12B.2 RideMate Frontend', () => {
  it('shows unavailable message when VITE_RIDEMATE_ENABLED is false', () => {
    vi.stubEnv('VITE_RIDEMATE_ENABLED', 'false');
    render(
      <MemoryRouter>
        <RideFeatureGuard>
          <div>Hidden Content</div>
        </RideFeatureGuard>
      </MemoryRouter>
    );
    expect(screen.getByText(/RideMate is Currently Unavailable/i)).toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it('renders RideMate landing page heading', () => {
    render(
      <MemoryRouter>
        <RideMateLandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Better together\./i)).toBeInTheDocument();
  });

  it('validates document file size and MIME type', () => {
    const bigFile = new File([new Uint8Array(6 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
    expect(validateRideDocumentFile(bigFile, 'identity_age')).toMatch(/5 MB/i);

    const pdfPhoto = new File([new Uint8Array(100)], 'car.pdf', { type: 'application/pdf' });
    expect(validateRideDocumentFile(pdfPhoto, 'vehicle_photo')).toMatch(/Unsupported file format/i);

    const validImg = new File([new Uint8Array(100)], 'car.jpg', { type: 'image/jpeg' });
    expect(validateRideDocumentFile(validImg, 'vehicle_photo')).toBeNull();
  });

  it('navigates 3-step onboarding wizard and validates underage DOB & consent', () => {
    render(
      <MemoryRouter>
        <RideMateJoinPage />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByPlaceholderText(/Your preferred name/i), { target: { value: 'Priyanshu' } });
    const dobInput = document.querySelector('input[type="date"]');
    fireEvent.change(dobInput, { target: { value: '2015-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 18 years old/i);

    fireEvent.change(dobInput, { target: { value: '2002-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    expect(screen.getByText(/How do you plan to use RideMate\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue to Review/i }));
    fireEvent.click(screen.getByRole('button', { name: /Join RideMate/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/accept the Terms/i);
  });
});

import RideMateVehiclesPage from '../pages/ridemate/RideMateVehiclesPage';
import RideMateVerificationPage from '../pages/ridemate/RideMateVerificationPage';
import AdminRideMatePage from '../pages/admin/AdminRideMatePage';
import { formatDocCategory } from '../services/rideDocumentService';
import { isDevPreviewActive } from '../services/rideDevPreview';

describe('Phase 12B.2 Extended RideMate Coverage', () => {
  it('formats all document categories into human-readable labels', () => {
    expect(formatDocCategory('identity_age')).toBe('Identity & Age Proof');
    expect(formatDocCategory('driving_licence')).toBe('Driving Licence');
    expect(formatDocCategory('rc')).toBe('Registration Certificate (RC)');
    expect(formatDocCategory('college_id')).toBe('College ID');
  });

  it('keeps dev preview disabled when preview=1 is absent', () => {
    expect(isDevPreviewActive()).toBe(false);
  });

  it('renders RideMateVehiclesPage empty state when no vehicles exist', async () => {
    render(
      <MemoryRouter>
        <RideMateVehiclesPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/No vehicles registered yet\./i)).toBeInTheDocument();
  });

  it('renders RideMateVerificationPage with Mobile OTP unavailable notice', async () => {
    render(
      <MemoryRouter>
        <RideMateVerificationPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Mobile OTP Verification Unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Optional College Verification/i)).toBeInTheDocument();
  });

  it('renders AdminRideMatePage with dedicated admin header and search filter', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter>
        <AdminRideMatePage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Verification Queue/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search by document type/i)).toBeInTheDocument();
  });
});
