import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
  },
}));
import { supabase } from '../lib/supabase';
import RideFeatureGuard from '../components/ridemate/RideFeatureGuard';
import RideMateLandingPage from '../pages/ridemate/RideMateLandingPage';
import RideMateJoinPage from '../pages/ridemate/RideMateJoinPage';
import { validateRideDocumentFile } from '../services/rideDocumentService';

describe('Phase 12B.2 RideMate Frontend', () => {
  it('shows unavailable message when VITE_RIDEMATE_ENABLED is false', async () => {
    vi.stubEnv('VITE_RIDEMATE_ENABLED', 'false');
    render(
      <MemoryRouter>
        <RideFeatureGuard>
          <div>Hidden Content</div>
        </RideFeatureGuard>
      </MemoryRouter>
    );
    expect(await screen.findByText(/RideMate is Currently Unavailable/i)).toBeInTheDocument();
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

  it('joins only with a name, 18 or older, and both consents', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: null });
    render(
      <MemoryRouter>
        <RideMateJoinPage />
      </MemoryRouter>
    );
    const join = await screen.findByRole('button', { name: /Join RideMate/i });
    fireEvent.change(screen.getByLabelText(/Display name/i), { target: { value: 'Priyanshu' } });
    fireEvent.click(join);
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 18 years old/i);

    fireEvent.click(screen.getByRole('checkbox', { name: /18 or older/i }));
    fireEvent.click(join);
    expect(screen.getByRole('alert')).toHaveTextContent(/accept the Terms/i);
    expect(supabase.rpc).not.toHaveBeenCalledWith('register_ride_member', expect.anything());

    fireEvent.click(screen.getByRole('checkbox', { name: /accept the terms/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /check my documents/i }));
    fireEvent.click(join);
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('register_ride_member', expect.objectContaining({ p_display_name: 'Priyanshu' })));
  });
});

import RideMateVehiclesPage from '../pages/ridemate/RideMateVehiclesPage';
import RideMateVerificationPage from '../pages/ridemate/RideMateVerificationPage';
import AdminRideMatePage from '../pages/admin/AdminRideMatePage';
import { formatDocCategory } from '../services/rideDocumentService';

describe('Phase 12B.2 Extended RideMate Coverage', () => {
  it('formats all document categories into human-readable labels', () => {
    expect(formatDocCategory('identity_age')).toBe('Identity & Age Proof');
    expect(formatDocCategory('driving_licence')).toBe('Driving Licence');
    expect(formatDocCategory('rc')).toBe('Registration Certificate (RC)');
    expect(formatDocCategory('college_id')).toBe('College ID');
  });

  it('renders RideMateVehiclesPage empty state when no vehicles exist', async () => {
    render(
      <MemoryRouter>
        <RideMateVehiclesPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/No vehicles registered yet\./i)).toBeInTheDocument();
  });

  it('explains how the phone is confirmed, and marks the college ID as optional', async () => {
    supabase.rpc.mockImplementation(async (name) => ({ data: name === 'get_my_ride_profile' ? { user_id: 'u1', display_name: 'Priya', membership_status: 'pending', identity_verification_status: 'pending' } : [], error: null }));
    render(
      <MemoryRouter>
        <RideMateVerificationPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('How we confirm your phone')).toBeInTheDocument();
    expect(screen.getByText('College (optional)')).toBeInTheDocument();
  });

  const admin = (url, answers) => {
    supabase.rpc.mockImplementation(async (name, args) => ({ data: typeof answers[name] === 'function' ? answers[name](args) : answers[name] ?? null, error: null }));
    return render(<MemoryRouter initialEntries={[`/admin/ridemate${url}`]}><AdminRideMatePage /></MemoryRouter>);
  };
  const waiting = { members: 1, vehicles: 0, documents: 2, expiring: 0, reports: 1, urgent: 1, oldest_document_at: '2026-01-01T00:00:00Z' };
  const metrics = { waiting, period: { new_members: 4, rides: 0, completed_rides: 0, cancelled_rides: 0, requests: 0, bookings: 0, accepted: 0, reports: 1 } };

  it('admin overview links what is waiting to its queue', async () => {
    admin('', { get_ride_admin_metrics: metrics, get_ride_admin_overview: { flags: {}, metrics: {}, regions: [] } });
    expect(await screen.findByRole('link', { name: /Emergency reports/ })).toHaveAttribute('href', expect.stringContaining('section=reports'));
    expect(screen.getByRole('link', { name: /Documents to check/ })).toHaveAttribute('href', expect.stringContaining('section=check-documents'));
    expect(screen.queryByRole('link', { name: /Vehicles to approve/ })).not.toBeInTheDocument();
    expect(await screen.findByText('Rides are closed')).toBeInTheDocument();
  });

  it('admin lists search on the server and load 30 rows at a time', async () => {
    const page = (n) => Array.from({ length: n }, (_, i) => ({ user_id: `m${i}`, name: `Member ${i}`, phone: '', status: 'active', phone_verified: true, created_at: '2026-01-01T00:00:00Z', pending_documents: 0 }));
    admin('?section=members', { get_ride_admin_metrics: metrics, get_ride_admin_list: (a) => page(a.p_offset ? 2 : 30) });
    fireEvent.click(await screen.findByRole('button', { name: 'Show 30 more' }));
    expect(await screen.findByText('32 rows')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name or phone'), { target: { value: 'Ravi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('get_ride_admin_list', expect.objectContaining({ p_kind: 'members', p_search: 'Ravi', p_offset: 0 })));
  });

  it('admin rejects a document only with a reason, and cannot approve an ended one', async () => {
    const doc = (id, category, expires_at) => ({ id, category, status: 'pending', expires_at, mime_type: 'image/png', vehicle_id: null, created_at: '2026-01-01T00:00:00Z' });
    supabase.functions.invoke.mockResolvedValue({ data: { signed_url: 'https://files.test/a.png' }, error: null });
    admin('?section=check-documents&member=u9&document=d1', {
      get_ride_admin_metrics: metrics, get_ride_admin_list: [], review_ride_document: {},
      get_ride_admin_member: { user_id: 'u9', name: 'Ravi', phone: '9000000002', phone_verified_at: null, status: 'pending', created_at: '2026-01-01T00:00:00Z', documents: [doc('d1', 'identity_age', null), doc('d2', 'driving_licence', '2020-01-01')], vehicles: [], reports: 0, history: [] },
    });
    expect(await screen.findByRole('img', { name: /Identity & Age Proof/ })).toHaveAttribute('src', 'https://files.test/a.png');
    expect(screen.getByRole('button', { name: 'Approve member' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /^Reason/ }), { target: { value: 'The photo is not clear' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('review_ride_document', expect.objectContaining({ p_document_id: 'd1', p_decision: 'rejected', p_rejection_reason: 'The photo is not clear' })));
    fireEvent.click(await screen.findByRole('button', { name: /Driving Licence/ }));
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });
});
