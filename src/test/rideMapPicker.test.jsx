import { it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import RideMapPicker from '../components/ridemate/RideMapPicker';
import { reverseGeocodeLocation } from '../services/geoapifyService';

const map = vi.hoisted(() => ({}));
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => children,
  useMapEvents: ({ click }) => { map.click = click; },
  Marker: () => null,
  TileLayer: () => null,
}));
vi.mock('../services/geoapifyService', () => ({ reverseGeocodeLocation: vi.fn() }));

it('ignores older lookups and prevents stale confirmation after network failure', async () => {
  const onConfirm = vi.fn();
  render(<RideMapPicker onConfirm={onConfirm} />);
  const confirm = screen.getByText('Confirm Location');
  const pick = lat => act(async () => { map.click({ latlng: { lat, lng: 80 } }); });
  let finish;
  reverseGeocodeLocation.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ location: { formattedAddress: 'Second' } })
    .mockRejectedValueOnce(new Error('offline'));
  await pick(16);
  await pick(17);
  await act(async () => { finish({ location: { formattedAddress: 'First' } }); });
  fireEvent.click(confirm);
  expect(onConfirm).toHaveBeenCalledWith({ formattedAddress: 'Second', latitude: 17, longitude: 80 });
  await pick(18);
  expect(confirm).toBeDisabled();
  expect(screen.getByText(/lookup failed/i)).toBeInTheDocument();
});
