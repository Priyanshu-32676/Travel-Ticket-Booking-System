import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
  },
}));

vi.mock('../services/ridePaymentService', async (importOriginal) => ({
  ...(await importOriginal()),
  getRidePaymentSettings: vi.fn().mockResolvedValue({ payments_enabled: false }),
  getPayoutAccount: vi.fn().mockResolvedValue(null),
  previewRideFare: vi.fn().mockResolvedValue({ data: null, error: null }),
}));

import { computeMaxOfferableSeats } from '../services/rideService';
import RideMateOfferPage from '../pages/ridemate/RideMateOfferPage';

describe('Phase 12C.3 Offer a Ride Wizard', () => {
  it('calculates dynamic max offerable seats for two-wheelers and four-wheelers', () => {
    expect(computeMaxOfferableSeats({ vehicle_type: 'motorcycle', registered_seating_capacity: 2 }, 1)).toBe(1);
    expect(computeMaxOfferableSeats({ vehicle_type: 'motorcycle', registered_seating_capacity: 1 }, 1)).toBe(0);
    expect(computeMaxOfferableSeats({ vehicle_type: 'sedan', registered_seating_capacity: 5 }, 2)).toBe(3);
    expect(computeMaxOfferableSeats({ vehicle_type: 'suv', registered_seating_capacity: 7 }, 3)).toBe(4);
  });

  it('renders RideMateOfferPage and enforces Step 01 route validation', async () => {
    render(
      <MemoryRouter>
        <RideMateOfferPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Plan Your Route/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    expect(screen.getByText(/Please select a valid pickup location/i)).toBeInTheDocument();
  });
});
