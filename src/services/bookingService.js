// Booking service operations will be wired to Supabase tables and RPCs
// once docs/DATABASE_SCHEMA.md and docs/BACKEND_CONTRACT.md are provided.

export async function createBookingRequest() {
  return {
    data: null,
    error: 'Booking requests cannot be submitted right now. Please try again later.',
  };
}

export async function listMyBookings() {
  return {
    data: [],
    total: 0,
    error: null,
  };
}

export async function getMyBookingDetails() {
  return {
    data: null,
    error: 'Booking details are unavailable right now.',
  };
}
