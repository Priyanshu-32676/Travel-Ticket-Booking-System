import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RideMatePoliciesPage from '../pages/ridemate/RideMatePoliciesPage';
import RideReportForm from '../components/ridemate/RideReportForm';
import RideLimits from '../components/ridemate/RideLimits';
import { MyComplaints, MyDecisions } from '../components/ridemate/RideMyComplaints';
import { RideFraudPanel, RideLegalPanel } from '../components/ridemate/RideAdminLegal';
import { ActionCard } from '../components/ridemate/RideAdminConduct';
import { AskHost } from '../components/ridemate/ui';
import { POLICIES } from '../content/ridemate/policies';
import { consentPoints } from '../content/ridemate/consent';
import { DECLARATIONS, POLICY_VERSION } from '../content/ridemate/version';
import { NOT_SERVICES, SERVICES } from '../content/ridemate/limits';
import { publishRide } from '../services/rideService';
import { submitRideReport } from '../services/rideBookingService';
import { tickAll } from './tickAll';

const db = vi.hoisted(() => ({ rpc: vi.fn(), functions: { invoke: vi.fn() }, from: vi.fn(), auth: { getSession: vi.fn() } }));
vi.mock('../lib/supabase', () => ({ supabase: db, isSupabaseConfigured: true }));
beforeEach(() => {
  vi.resetAllMocks();
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { fraud_assistance_enabled: false }, error: null }), single: async () => ({ data: { fraud_assistance_enabled: false }, error: null }) };
  db.from.mockReturnValue(q);
});
const rpc = (map) => db.rpc.mockImplementation(async (name) => ({ data: map[name] ?? null, error: null }));
const page = (path) => render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/ridemate/policies" element={<RideMatePoliciesPage />} /><Route path="/ridemate/policies/:slug" element={<RideMatePoliciesPage />} /></Routes></MemoryRouter>);
const text = POLICIES.map((p) => [p.title, p.summary, ...p.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap((b) => b.list ?? [b.text])])].join('\n')).join('\n\n');

describe('the policies', () => {
  it('has all 32, each with real content', () => {
    expect(POLICIES).toHaveLength(32);
    expect(new Set(POLICIES.map((p) => p.slug)).size).toBe(32);
    for (const p of POLICIES) {
      expect(p.title && p.summary, p.slug).toBeTruthy();
      expect(p.sections.length, p.slug).toBeGreaterThan(1);
      for (const s of p.sections) expect(s.blocks.length, `${p.slug}: ${s.heading}`).toBeGreaterThan(0);
    }
    expect(text).not.toContain('{{');
  });
  // The version is what a member accepts. When this fails, change POLICY_VERSION and POLICY_DATE, ride_feature_flags.policy_version and then the fingerprint.
  it('gets a new version whenever a text changes', () => {
    expect([POLICY_VERSION, createHash('sha256').update(text).digest('hex').slice(0, 16)]).toEqual(['2027-01-02-draft-9', 'd18798a4c1423786']);
  });
  it('never makes a promise that RideMate cannot keep', () => {
    for (const bad of [/100\s?% safe/i, /guaranteed (earnings|refund|reimbursement|compensation|insurance)/i, /government.(certified|approved|verified) (driver|member)/i, /BlaBlaCar/i, /KL University/i]) {
      for (const hit of text.matchAll(new RegExp(bad, 'gi'))) expect(text.slice(Math.max(0, hit.index - 90), hit.index + 60)).toMatch(/\b(not|no|never|nobody|cannot)\b/i);
    }
  });
  it('uses the name of today only', () => {
    expect(text).not.toMatch(/yatra ?setu/i);
  });
  it('links only to policies that exist', () => {
    for (const context of Object.keys(DECLARATIONS)) {
      const { container, unmount } = render(<>{consentPoints(context).map((p) => <p key={p.key}>{p.label}{p.text}</p>)}</>);
      expect(consentPoints(context).every((p) => p.label && p.text)).toBe(true);
      container.querySelectorAll('a').forEach((a) => expect(POLICIES.map((p) => `/ridemate/policies/${p.slug}`)).toContain(a.getAttribute('href')));
      unmount();
    }
  });
  it('shows the list and every text as a draft that a lawyer has not reviewed yet', () => {
    const list = page('/ridemate/policies');
    expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href').startsWith('/ridemate/policies/'))).toHaveLength(32);
    expect(screen.getByText(/waiting for review by a qualified Indian lawyer/)).toBeInTheDocument();
    list.unmount();
    page('/ridemate/policies/terms');
    expect(screen.getByText(/waiting for review by a qualified Indian lawyer/)).toBeInTheDocument();
    for (const s of NOT_SERVICES) expect(screen.getByText(s)).toBeInTheDocument();
  });
  it('says what it does and does not offer', () => {
    render(<RideLimits />);
    for (const s of [...SERVICES, ...NOT_SERVICES]) expect(screen.getByText(s)).toBeInTheDocument();
  });
});

describe('confirming', () => {
  it('saves the confirmation first, and stops when that fails', async () => {
    rpc({});
    await publishRide('r1');
    expect(db.rpc.mock.calls.map(([n]) => n)).toEqual(['accept_ride_policies', 'publish_ride']);
    expect(db.rpc.mock.calls[0][1]).toEqual({ p_context: 'publish', p_version: POLICY_VERSION, p_declarations: DECLARATIONS.publish, p_subject_id: 'r1' });
    db.rpc.mockReset().mockResolvedValue({ data: null, error: { message: 'POLICY_CHANGED: The policies have changed' } });
    expect((await publishRide('r1')).error).toMatch(/changed/);
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it('never delays a call for help', async () => {
    rpc({ submit_ride_report: { report_reference: 'RS-1' } });
    await submitRideReport({ category: 'sos', details: 'Help' });
    expect(db.rpc.mock.calls.map(([n]) => n)).toEqual(['submit_ride_report']);
  });
});

describe('complaints', () => {
  it('sends the complaint with its evidence and tells which file did not arrive', async () => {
    rpc({ submit_ride_report: { report_id: 's1', report_reference: 'RS-1' } });
    db.functions.invoke.mockResolvedValueOnce({ data: {}, error: null }).mockResolvedValueOnce({ data: null, error: { context: { json: async () => ({ error: 'This PDF contains active content.' }) } } });
    render(<RideReportForm bookingId="b1" />);
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'fraud' } });
    expect(screen.getByRole('link', { name: 'Call 1930' })).toHaveAttribute('href', 'tel:1930');
    fireEvent.change(screen.getByLabelText(/^Details/), { target: { value: 'Paid through a link and lost ₹900' } });
    const pdf = (name) => new File(['%PDF-1.4'], name, { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/^Evidence/), { target: { files: [pdf('one.pdf'), pdf('two.pdf')] } });
    fireEvent.click(screen.getByRole('button', { name: 'Send complaint' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/confirm that what you write is true/);
    expect(db.rpc).not.toHaveBeenCalled();
    tickAll();
    fireEvent.click(screen.getByRole('button', { name: 'Send complaint' }));
    expect(await screen.findByText('RS-1')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/two\.pdf: This PDF contains active content/);
    expect(db.functions.invoke.mock.calls[0][0]).toBe('ridemate_evidence');
    expect(db.functions.invoke.mock.calls[0][1].body.get('report_id')).toBe('s1');
  });
  it('sends people in danger to 112 first', () => {
    render(<RideReportForm />);
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'accident' } });
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
  });
  const report = { id: 's1', report_reference: 'RS-1', category: 'fraud', status: 'OPEN', created_at: '2026-12-31T05:00:00Z', decide_by: '2027-01-07T05:00:00Z', booking_reference: 'RB-1', files: 0, claim: null, outcome: null };
  it('offers fraud assistance only while the programme is open', async () => {
    const { rerender } = render(<MyComplaints reports={[report]} assistance={false} onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Ask for fraud assistance' })).not.toBeInTheDocument();
    rpc({});
    rerender(<MyComplaints reports={[report]} assistance onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask for fraud assistance' }));
    expect(screen.getByText(/not guaranteed/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/How much did you lose/), { target: { value: '899.99' } });
    fireEvent.change(screen.getByLabelText(/How did it happen/), { target: { value: 'I paid a false link, nothing came back' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('submit_ride_fraud_claim', { p_report_id: 's1', p_claimed_paise: 89999, p_statement: 'I paid a false link, nothing came back', p_police_reference: null }));
  });
});

const action = { id: 'a1', action_reference: 'RA-1', action: 'publishing_restriction', reason: 'Repeated paid trips', evidence: 'RS-1', created_at: '2026-12-30T05:00:00Z', ends_at: '2099-01-01T05:00:00Z', lifted_at: null, appeal: null, appeals: [], active: true, member: 'Asha' };
describe('decisions about an account', () => {
  it('shows the reason and lets the member ask again', async () => {
    rpc({});
    render(<><MyDecisions actions={[action]} onChange={() => {}} /><AskHost /></>);
    expect(screen.getByText('Repeated paid trips')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ask us to look again' }));
    fireEvent.change(await screen.findByLabelText('What should we know?'), { target: { value: 'Those were my own office trips' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('submit_ride_appeal', { p_action_id: 'a1', p_details: 'Those were my own office trips' }));
  });
  it('lets a reviewer answer', async () => {
    rpc({});
    render(<><ActionCard a={{ ...action, appeals: [{ id: 'p1', status: 'OPEN', details: 'Those were my own trips' }] }} withName onChange={() => {}} /><AskHost /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Change the decision' }));
    fireEvent.change(await screen.findByLabelText('Answer to the member'), { target: { value: 'You are right, sorry' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('decide_ride_appeal', { p_appeal_id: 'p1', p_accept: true, p_note: 'You are right, sorry' }));
  });
});

describe('admin', () => {
  it('shows what is missing and records it only with a reference', async () => {
    rpc({ get_ride_compliance: { items: [{ key: 'aggregator_position', title: 'Aggregator licence', detail: 'Section 93', status: 'open', needed_for: ['public_rides_enabled'] }], missing: { public_rides_enabled: ['aggregator_position'], bookings_enabled: ['aggregator_position'], payments_enabled: ['x', 'y'], fraud_assistance_enabled: [] } }, set_ride_compliance_item: { documented: true, switched_off: [] } });
    render(<RideLegalPanel />);
    expect(await screen.findByText('2 still missing')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getByLabelText(/Reference of the document/)).toBeRequired();
    fireEvent.change(sheet.getByLabelText(/Reference of the document/), { target: { value: 'Letter 12/2027' } });
    fireEvent.change(sheet.getByLabelText(/^Note \(optional\)/), { target: { value: 'Transport department, 3 January 2027' } });
    fireEvent.click(sheet.getByRole('button', { name: 'Save with my name' }));
    await waitFor(() => expect(db.rpc).toHaveBeenCalledWith('set_ride_compliance_item', { p_key: 'aggregator_position', p_documented: true, p_reference: 'Letter 12/2027', p_note: 'Transport department, 3 January 2027' }));
  });
  it('keeps approval of fraud assistance closed while the programme is off', async () => {
    rpc({ get_ride_fraud_claims: [{ id: 'c1', claim_reference: 'RF-1', status: 'SUBMITTED', claimant: 'Asha', statement: 'I lost money', report_reference: 'RS-1', booking_reference: 'RB-1', claimed_paise: 90000, verified_paise: null, recovered_paise: null, evidence: [], history: [], created_at: '2026-12-31T05:00:00Z' }] });
    render(<RideFraudPanel />);
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByText('The programme is switched off')).toBeInTheDocument();
  });
});
