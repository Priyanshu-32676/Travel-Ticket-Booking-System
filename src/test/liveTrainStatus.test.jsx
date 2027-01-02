import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LiveTrainStatus from '../components/train/LiveTrainStatus';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../services/railRadarService', () => ({ requestRailRadar: request }));

describe('live train status', () => {
  beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); sessionStorage.clear(); });
  it('checks a number only when requested and saves a non-personal recent search', async () => {
    request.mockResolvedValue({ data: { trainNumber: '12919', trainName: 'Express', status: 'running', route: [] } });
    render(<LiveTrainStatus publicAccess />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Train number or name'), { target: { value: '12919' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByText('12919 · Express');
    expect(request).toHaveBeenCalledWith('live', { number: '12919' }, true);
    expect(JSON.parse(localStorage.getItem('recent-train-searches'))).toEqual([{ number: '12919', name: 'Express' }]);
  });
  it('loads a linked journey once and refreshes with the same date', async () => {
    request.mockResolvedValue({ data: { trainNumber: '12919', trainName: 'Express', status: 'running', route: [] } });
    render(<LiveTrainStatus publicAccess initialNumber="12919" initialDate="2027-01-07" />);
    await screen.findByText('12919 · Express');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenLastCalledWith('live', { number: '12919', date: '2027-01-07' }, true);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(request).toHaveBeenLastCalledWith('live', { number: '12919', date: '2027-01-07' }, true);
  });

  it('shows the reported station on the complete visual route', async () => {
    const route = ['Origin', 'Second', 'Third', 'Reported', 'Destination'].map((stationName, sequence) => ({
      stationName, stationCode: 'S' + sequence, sequence, isHalt: true,
      scheduledArrival: '2027-01-07T08:00:00+05:30', scheduledDeparture: '2027-01-07T08:05:00+05:30'
    }));
    request.mockResolvedValue({ data: { trainNumber: '12919', trainName: 'Express', status: 'running',
      currentLocation: { sequence: 3, stationName: 'Reported' }, route } });
    render(<LiveTrainStatus publicAccess initialNumber="12919" />);
    await screen.findByText('12919 · Express');
    expect(screen.getByText('Last reported location')).toBeInTheDocument();
    expect(screen.getByText('Origin')).toBeInTheDocument();
    expect(screen.getByText('Destination')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show location' })).toBeInTheDocument();
  });

  it('shows a useful error when the provider is unavailable', async () => {
    request.mockResolvedValue({ error: 'Service unavailable' });
    render(<LiveTrainStatus />);
    fireEvent.change(screen.getByLabelText('Train number or name'), { target: { value: '12919' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Service unavailable');
  });

  it('restores the selected train after a page reload and keeps it if updating fails', async () => {
    const data = { trainNumber: '12919', trainName: 'Express', status: 'running', route: [] };
    request.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ error: 'Service unavailable' });
    const page = render(<LiveTrainStatus publicAccess />);
    fireEvent.change(screen.getByLabelText('Train number or name'), { target: { value: '12919' } });
    fireEvent.change(screen.getByLabelText('Source departure date (optional)'), { target: { value: '2027-01-07' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByText('12919 · Express');
    page.unmount();
    render(<LiveTrainStatus publicAccess />);
    expect(screen.getByLabelText('Train number or name')).toHaveValue('12919');
    expect(screen.getByLabelText('Source departure date (optional)')).toHaveValue('2027-01-07');
    expect(screen.getByText('12919 · Express')).toBeInTheDocument();
    await screen.findByText(/Showing the last update/);
    expect(request).toHaveBeenLastCalledWith('live', { number: '12919', date: '2027-01-07' }, true);
    expect(screen.getByText('12919 · Express')).toBeInTheDocument();
  });

  it('replaces the saved status when another train is selected', async () => {
    request.mockResolvedValueOnce({ data: { trainNumber: '12919', trainName: 'First', route: [] } })
      .mockResolvedValueOnce({ data: { trainNumber: '12296', trainName: 'Second', route: [] } });
    render(<LiveTrainStatus />);
    const input = screen.getByLabelText('Train number or name');
    fireEvent.change(input, { target: { value: '12919' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByText('12919 · First');
    fireEvent.change(input, { target: { value: '12296' } });
    expect(screen.getByText('12919 · First')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByText('12296 · Second');
    expect(JSON.parse(sessionStorage.getItem('selected-live-train-status')).search.number).toBe('12296');
  });
});
