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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Share the Journey. Share the Cost.');
    expect(screen.getByRole('link', { name: 'RideMate policies' })).toHaveAttribute('href', '/ridemate/policies');
  });

  it('validates document file size and MIME type', () => {
    const bigFile = new File([new Uint8Array(6 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
    expect(validateRideDocumentFile(bigFile, 'identity_age')).toMatch(/5 MB/i);

    const pdfPhoto = new File([new Uint8Array(100)], 'car.pdf', { type: 'application/pdf' });
    expect(validateRideDocumentFile(pdfPhoto, 'vehicle_photo')).toMatch(/Unsupported file format/i);

    const validImg = new File([new Uint8Array(100)], 'car.jpg', { type: 'image/jpeg' });
    expect(validateRideDocumentFile(validImg, 'vehicle_photo')).toBeNull();
  });

  // Joining asks for more since Phase 3: legal name, birth date, place, category and all three agreements.
  it('joins only as an adult with full details and all agreements', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: null });
    render(<MemoryRouter><RideMateJoinPage /></MemoryRouter>);
    const join = await screen.findByRole('button', { name: /Join RideMate/i });
    const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const refused = (text) => { fireEvent.click(join); expect(screen.getByRole('alert')).toHaveTextContent(text); };
    refused(/full name/i);
    type(/^Full name/, 'Priya Sharma'); type(/^Display name/, 'Rahul');
    refused(/part of your full name/i);
    type(/^Display name/, 'Priya'); type(/^Date of birth/, `${new Date().getFullYear() - 17}-01-01`);
    refused(/at least 18 years old/i);
    type(/^Date of birth/, '2000-02-02'); type('City', 'Vijayawada'); type('State', 'Andhra Pradesh');
    refused(/what you do/i);
    expect(screen.queryByLabelText('Roll number')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'College student' }));
    refused(/college, roll number and course/i);
    type('College', 'Sample College'); type('Roll number', 'S-1'); type('Course', 'B.Tech'); type('Year of study', '2'); type('You finish in', String(new Date().getFullYear() + 2));
    screen.getAllByRole('checkbox').forEach((b) => expect(b).not.toBeChecked());
    refused(/confirm every point/i);
    fireEvent.click(screen.getByRole('checkbox', { name: /accept the RideMate terms/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /check my documents/i }));
    refused(/confirm every point/i);
    fireEvent.click(screen.getByRole('checkbox', { name: /does not provide/i }));
    refused(/safety rules/i);
    expect(supabase.rpc).not.toHaveBeenCalledWith('register_ride_member', expect.anything());
    fireEvent.click(screen.getByRole('checkbox', { name: /follow the safety rules/i }));
    fireEvent.click(join);
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('register_ride_member', expect.objectContaining({ p_display_name: 'Priya', p_details: expect.objectContaining({ legal_name: 'Priya Sharma', member_category: 'college_student', roll_number: 'S-1', accept_safety: true }) })));
  });
});

import RideMateVehiclesPage from '../pages/ridemate/RideMateVehiclesPage';
import RideMateVerificationPage from '../pages/ridemate/RideMateVerificationPage';
import AdminRideMatePage from '../pages/admin/AdminRideMatePage';
import RideDocUpload from '../components/ridemate/RideDocUpload';
import { formatDocCategory } from '../services/rideDocumentService';
import { checkText, driverSteps, expiryWarnings, memberSteps, progress } from '../utils/rideOnboarding';
import { VERIFIED_VEHICLES } from './support/rideSamples';

const check = (item, status = 'approved', o = {}) => ({ item, status, required: true, reason: null, expires_at: null, document_id: null, renewal: null, ...o });
const VERIFICATION = {
  profile: { display_name: 'Priya', legal_name: 'Priya Sharma', city: 'Vijayawada', member_category: 'college_student', membership_status: 'pending', safety_accepted_at: '2026-01-01T00:00:00Z' }, phone: '9000000001', student: { college_name: 'Sample College', course: 'B.Tech', academic_year: 2 },
  badges: { member: false, student: false, driver: false }, member: [check('membership', 'pending'), check('phone', 'pending'), check('identity', 'rejected', { reason: 'The photo is blurred' }), check('profile_photo', 'under_review'), check('profile')],
  student_checks: [check('student_details'), check('college_id', 'not_submitted')], driver: [check('driving_licence', 'not_submitted'), check('driver_guidelines', 'not_submitted')], vehicles: [], requests: [], conflicts: 0, rides_to_fix: 0, history: [],
};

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

  it('shows every item with its state and reason, and asks college questions only from students', async () => {
    supabase.rpc.mockImplementation(async (name) => ({ data: name === 'get_my_ride_verification' ? VERIFICATION : null, error: null }));
    const { unmount } = render(<MemoryRouter><RideMateVerificationPage /></MemoryRouter>);
    expect(await screen.findByText('How we confirm your phone')).toBeInTheDocument();
    expect(screen.getAllByText('Not approved: The photo is blurred').length).toBeGreaterThan(0);
    expect(screen.getByRole('progressbar', { name: 'Verification progress' })).toHaveAttribute('aria-valuetext', '1 of 5 done');
    expect(screen.getByRole('button', { name: 'Add: College ID' })).toBeInTheDocument();
    unmount();
    supabase.rpc.mockImplementation(async () => ({ data: { ...VERIFICATION, student_checks: [], profile: { ...VERIFICATION.profile, member_category: 'other' } }, error: null }));
    render(<MemoryRouter><RideMateVerificationPage /></MemoryRouter>);
    await screen.findByText('How we confirm your phone');
    expect(screen.queryByText('College ID')).not.toBeInTheDocument();
  });

  it('turns the checks into steps in a fixed order and warns before a paper ends', () => {
    const day = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    expect(memberSteps(VERIFICATION).map((s) => [s.id, s.state])).toEqual([['profile', 'done'], ['identity', 'problem'], ['profile_photo', 'waiting'], ['phone', 'waiting'], ['membership', 'waiting']]);
    expect(driverSteps(VERIFICATION).at(-1)).toMatchObject({ id: 'vehicle', state: 'todo' });
    const all = { member: [], driver: [], vehicles: [VERIFIED_VEHICLES[4]] };
    expect(driverSteps(all).at(-1).state).toBe('problem');
    expect(progress(driverSteps({ ...all, vehicles: VERIFIED_VEHICLES }))).toBe(1);
    const papers = (o) => ({ member: [], driver: [check('driving_licence', 'approved', { expires_at: day(10), ...o })], vehicles: [] });
    expect(expiryWarnings(papers())[0]).toMatchObject({ item: 'driving_licence', daysLeft: 10 });
    expect(expiryWarnings(papers({ renewal: 'pending' }))).toEqual([]);
    expect(expiryWarnings(papers({ expires_at: day(31) }))).toEqual([]);
    expect(checkText(papers({ renewal: 'pending' }).driver[0])).toMatch(/new copy is with our team/);
    expect(checkText(check('rc', 'expired', { expires_at: day(-1) }))).toMatch(/^Ended on/);
  });

  it('sends a masked Aadhaar only when the member confirms it, and keeps the file after a failure', async () => {
    const sent = [];
    supabase.auth = { getSession: async () => ({ data: { session: { access_token: 't' } } }) };
    class FakeCall { constructor() { this.upload = {}; } open() {} setRequestHeader() {} send(form) { sent.push(Object.fromEntries(form)); this.status = sent.length === 1 ? 500 : 201; this.responseText = sent.length === 1 ? '{"error":"The file could not be stored. Please try again."}' : '{"status":"pending"}'; this.onload(); } }
    vi.stubGlobal('XMLHttpRequest', FakeCall);
    const done = vi.fn();
    render(<MemoryRouter><RideDocUpload check={check('identity', 'not_submitted')} initialOpen onUploaded={done} /></MemoryRouter>);
    const refused = (text) => { fireEvent.click(screen.getByRole('button', { name: 'Send for checking' })); expect(screen.getByRole('alert')).toHaveTextContent(text); };
    refused(/choose a file first/i);
    fireEvent.change(screen.getByLabelText('Identity and age proof', { selector: 'input' }), { target: { files: [new File([new Uint8Array(50)], 'id.pdf', { type: 'application/pdf' })] } });
    await screen.findByText('id.pdf');
    refused(/which ID/i);
    fireEvent.change(screen.getByLabelText('Which ID?'), { target: { value: 'aadhaar_masked' } });
    refused(/masked Aadhaar/i);
    fireEvent.click(screen.getByRole('checkbox', { name: /last 4 digits/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send for checking' }));
    expect(await screen.findByText('The file could not be stored. Please try again.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent[1]).toMatchObject({ doc_category: 'identity_age', doc_type: 'aadhaar_masked', masked: 'true' });
    vi.unstubAllGlobals();
  });

  const admin = (url, answers) => {
    supabase.rpc.mockImplementation(async (name, args) => ({ data: typeof answers[name] === 'function' ? answers[name](args) : answers[name] ?? null, error: null }));
    return render(<MemoryRouter initialEntries={[`/admin/ridemate${url}`]}><AdminRideMatePage /></MemoryRouter>);
  };
  const waiting = { members: 1, vehicles: 0, documents: 2, expiring: 0, reports: 1, urgent: 1, oldest_document_at: '2026-01-01T00:00:00Z' };
  const metrics = { waiting, period: { new_members: 4, rides: 0, completed_rides: 0, cancelled_rides: 0, requests: 0, bookings: 0, accepted: 0, reports: 1 } };

  const counts = { identity: 2, vehicles: 0, reports: 1, urgent: 1 };

  it('admin overview links what is waiting to its queue', async () => {
    admin('', { get_ride_admin_metrics: metrics, get_ride_review_counts: counts, get_ride_admin_overview: { flags: {}, metrics: {}, regions: [] } });
    expect(await screen.findByRole('link', { name: /Emergency reports/ })).toHaveAttribute('href', expect.stringContaining('section=reports'));
    expect(screen.getByRole('link', { name: /IDs and photos/ })).toHaveAttribute('href', expect.stringContaining('section=identity'));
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
    admin('?section=identity&member=u9&document=d1', {
      get_ride_admin_metrics: metrics, get_ride_review_queue: [], review_ride_document: {},
      get_ride_admin_member: { user_id: 'u9', name: 'Ravi', phone: '9000000002', phone_verified_at: null, status: 'pending', created_at: '2026-01-01T00:00:00Z', documents: [doc('d1', 'identity_age', null), doc('d2', 'driving_licence', '2020-01-01')], vehicles: [], checks: [check('identity', 'pending')], requests: [], reports: 0, history: [] },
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
