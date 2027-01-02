import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TrainToolsPage from '../pages/customer/TrainToolsPage';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../services/railRadarService', () => ({ requestRailRadar: request }));

describe('train tools', () => {
  beforeEach(() => { request.mockReset(); sessionStorage.clear(); localStorage.clear(); });

  it('loads status only on request and opens a timetable even if the train is not running', async () => {
    request.mockResolvedValueOnce({ error: 'This train does not run on the selected date.' });
    request.mockResolvedValueOnce({ data: {
      train: { source: { name: 'Delhi' }, destination: { name: 'Mumbai' }, duration: 120 },
      route: [{ station: { name: 'Delhi', code: 'NDLS' }, departure: '10:00', departureDay: 1 }],
    } });
    render(<TrainToolsPage />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Train number or name'), { target: { value: '12919' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Timetable' }));
    await screen.findByText('Delhi (NDLS)');
    expect(request).toHaveBeenLastCalledWith('schedule', { number: '12919' });
  });

  it('opens a train from station results', async () => {
    request.mockResolvedValueOnce({ data: { trains: [{
      train: { number: '12919', name: 'Express' }, from: { departure: '10:00' },
      to: { arrival: '11:00' }, duration: 60,
    }] } });
    request.mockResolvedValueOnce({ data: { trainNumber: '12919', trainName: 'Express', route: [] } });
    render(<TrainToolsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Between stations' }));
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'UJN' } });
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'INDB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search trains' }));
    fireEvent.click(await screen.findByRole('button', { name: '12919 · Express' }));
    await waitFor(() => expect(request).toHaveBeenLastCalledWith('live', { number: '12919' }, false));
  });

  it('uses the shared live route timeline in customer tools', async () => {
    request.mockResolvedValue({ data: {
      trainNumber: '12296', trainName: 'Sanghamitra SF Express', status: 'running', isLive: true,
      currentLocation: { sequence: 1, stationName: 'Ara' },
      route: ['Danapur', 'Ara', 'Destination'].map((stationName, sequence) => ({
        stationName, sequence, isHalt: true,
      })),
    } });
    render(<TrainToolsPage />);
    fireEvent.change(screen.getByLabelText('Train number or name'), { target: { value: '12296' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check Live Status' }));
    await screen.findByText('12296 · Sanghamitra SF Express');
    expect(screen.getByRole('region', { name: 'Train route' })).toBeInTheDocument();
    expect(screen.getByText('Live reported location')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show location' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('live', { number: '12296' }, false);
  });
});
