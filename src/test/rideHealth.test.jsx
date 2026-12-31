import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('../services/rideBookingService', () => ({ getRideHealth: vi.fn(), checkRideFunctions: vi.fn() }));
import RideAdminHealth, { PROBLEMS } from '../components/ridemate/RideAdminHealth';
import { getRideHealth } from '../services/rideBookingService';
import { adminSample } from '../../e2e/support/ridemate';

const sample = () => structuredClone(adminSample().rpc.get_ride_health);
const show = (data) => { getRideHealth.mockResolvedValue({ data, error: '' }); render(<MemoryRouter><RideAdminHealth /></MemoryRouter>); };
beforeEach(() => vi.clearAllMocks());

it('says what is wrong, what to do, and where', async () => {
  show(sample());
  expect(await screen.findByRole('heading', { name: 'Something needs you now' })).toBeInTheDocument();
  expect(screen.getByText(/A server function does not answer \(Address search and routes\)/)).toBeInTheDocument();
  expect(screen.getByText(/Make the refund in the Razorpay Dashboard/)).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Open Payments' })[0]).toHaveAttribute('href', expect.stringContaining('section=payments'));
  expect(screen.getByRole('meter', { name: 'Database connections' })).toHaveAttribute('aria-valuenow', '19');
  expect(screen.getByText('Broken (503)')).toBeInTheDocument();
});

it('claims that everything works only when the server found nothing', async () => {
  show({ ...sample(), problems: [] });
  expect(await screen.findByRole('heading', { name: 'Everything works' })).toBeInTheDocument();
  const jobs = screen.getByRole('heading', { name: 'Scheduled jobs' }).closest('section, div.rm-card, article') ?? document.body;
  expect(within(jobs).getByText('Off')).toBeInTheDocument();
});

it('shows no numbers when the server gives none', async () => {
  getRideHealth.mockResolvedValue({ data: null, error: 'No connection' });
  render(<MemoryRouter><RideAdminHealth /></MemoryRouter>);
  expect(await screen.findByText(/the database itself may be away/)).toBeInTheDocument();
  expect(screen.queryByRole('meter')).toBeNull();
});

it('has an instruction for every problem that the database can report', () => {
  const sql = readFileSync('supabase/migrations/20270126090000_ridemate_security_watch.sql', 'utf8');
  const keys = [...sql.slice(sql.indexOf('ride_health_problems(f JSONB)'), sql.indexOf('CREATE OR REPLACE FUNCTION private.watch_ride_health')).matchAll(/(?:SELECT|VALUES|,|^) *\n? *\(?'([a-z]+_[a-z_]+|connections)', (?:'(?:red|amber)'|CASE|\(f#|\(f->|round)/g)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThan(24);
  expect(keys.filter((k) => !PROBLEMS[k])).toEqual([]);
});
