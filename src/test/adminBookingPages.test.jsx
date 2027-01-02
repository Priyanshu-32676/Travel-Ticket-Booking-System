import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminBookingDetailPage from '../pages/admin/AdminBookingDetailPage';
import AdminBookingsPage from '../pages/admin/AdminBookingsPage';
import * as adminService from '../services/adminService';

vi.mock('../services/adminService', () => ({
  getAdminBookingDetail: vi.fn(),
  listAdminBookings: vi.fn(),
  startBookingReview: vi.fn(),
  startBookingProcessing: vi.fn(),
  confirmBooking: vi.fn(),
  cancelAdminBooking: vi.fn(),
}));

describe('Admin booking train class rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows train class and train details on AdminBookingDetailPage for Train bookings', async () => {
    adminService.getAdminBookingDetail.mockResolvedValue({
      data: {
        id: 'bk-1',
        reference: 'TRV-2026-0001',
        travelType: 'Train',
        bookingType: 'tatkal',
        trainNumberOrName: '12723 Telangana Express',
        trainClass: '3A',
        boardingStation: 'SC',
        source: 'Secunderabad',
        destination: 'New Delhi',
        journeyDate: '2026-12-30',
        returnDate: null,
        specialRequirements: '',
        status: 'request_submitted',
        customerName: 'Asha',
        customerPhone: '+91 9876543210',
        createdAt: '2026-12-28T10:00:00Z',
        passengers: [
          {
            id: 'p-1',
            fullName: 'Asha',
            age: 29,
            gender: 'female',
            passengerType: 'adult',
            berthPreference: 'Side Lower',
          },
        ],
        quotations: [],
        payments: [],
        ticket: null,
        history: [],
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/admin/bookings/bk-1']}>
        <Routes>
          <Route
            path="/admin/bookings/:id"
            element={<AdminBookingDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Train details')).toBeInTheDocument();
    expect(screen.getByText('3A')).toBeInTheDocument();
    expect(screen.getByText('Tatkal')).toBeInTheDocument();
    expect(screen.getByText('12723 Telangana Express')).toBeInTheDocument();
    expect(screen.getByText('3A')).toBeInTheDocument();
    expect(screen.getByText('SC')).toBeInTheDocument();
    expect(screen.getByText(/Berth: Side Lower/)).toBeInTheDocument();
  });

  it('shows "Not provided" when an older Train booking has no class', async () => {
    adminService.getAdminBookingDetail.mockResolvedValue({
      data: {
        id: 'bk-2',
        reference: 'TRV-2026-0002',
        travelType: 'Train',
        bookingType: 'normal',
        trainNumberOrName: '12621 Tamil Nadu Express',
        trainClass: null,
        boardingStation: null,
        source: 'Chennai',
        destination: 'New Delhi',
        journeyDate: '2026-12-31',
        returnDate: null,
        specialRequirements: '',
        status: 'request_submitted',
        customerName: 'Ravi',
        customerPhone: '+91 9876543211',
        createdAt: '2026-12-28T10:00:00Z',
        passengers: [],
        quotations: [],
        payments: [],
        ticket: null,
        history: [],
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/admin/bookings/bk-2']}>
        <Routes>
          <Route
            path="/admin/bookings/:id"
            element={<AdminBookingDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Train details')).toBeInTheDocument();
    expect(screen.getByText('Normal')).toBeInTheDocument();
    expect(screen.getAllByText('Not provided').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Not provided').length).toBeGreaterThanOrEqual(1);
  });

  it('shows separate "Class: 3A" badge and no combined "Tatkal · 3A" label on AdminBookingsPage', async () => {
    adminService.listAdminBookings.mockResolvedValue({
      data: [
        {
          id: 'bk-1',
          reference: 'TRV-2026-0001',
          customerName: 'Asha',
          customerPhone: '+91 9876543210',
          travelType: 'Train',
          bookingType: 'tatkal',
          trainClass: '3A',
          source: 'Secunderabad',
          destination: 'New Delhi',
          journeyDate: '2026-12-30',
          passengerCount: 1,
          status: 'request_submitted',
        },
        {
          id: 'bk-2',
          reference: 'TRV-2026-0002',
          customerName: 'Ravi',
          customerPhone: '+91 9876543211',
          travelType: 'Flight',
          bookingType: null,
          trainClass: null,
          source: 'Hyderabad',
          destination: 'Mumbai',
          journeyDate: '2026-12-31',
          passengerCount: 1,
          status: 'under_review',
        },
      ],
      error: null,
    });

    render(
      <MemoryRouter>
        <AdminBookingsPage />
      </MemoryRouter>
    );

    expect((await screen.findAllByText('TRV-2026-0001')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Class: 3A').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Tatkal · 3A/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Flight/).length).toBeGreaterThanOrEqual(1);
  });
});
