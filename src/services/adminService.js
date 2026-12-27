// Admin queries, RPCs, and storage uploads will be wired to Supabase once
// docs/DATABASE_SCHEMA.md, docs/BACKEND_CONTRACT.md, and docs/SECURITY_RULES.md arrive.

export async function getAdminDashboardStats() {
  return {
    data: {
      totalBookings: 0,
      pendingRequests: 0,
      quotationsSent: 0,
      paymentsToVerify: 0,
      confirmedBookings: 0,
    },
    error: null,
  };
}

export async function listAdminBookings() {
  return { data: [], error: null };
}

export async function getAdminBookingDetail() {
  return {
    data: null,
    error: 'Booking details are unavailable right now.',
  };
}

export async function updateAdminBooking() {
  return {
    error: 'Booking updates are not available right now.',
  };
}

export async function listAdminCustomers() {
  return { data: [], error: null };
}

export async function listAdminQuotations() {
  return { data: [], error: null };
}

export async function createOrSendQuotation() {
  return {
    error: 'Quotation submission is not available right now.',
  };
}

export async function listAdminPayments() {
  return { data: [], error: null };
}

export async function reviewAdminPayment() {
  return {
    error: 'Payment verification is not available right now.',
  };
}

export async function listAdminTickets() {
  return { data: [], error: null };
}

export async function uploadAdminTicket() {
  return {
    error: 'Ticket upload is not available right now.',
  };
}

export async function getAdminAgencySettings() {
  return { data: null, error: null };
}

export async function saveAdminAgencySettings() {
  return {
    error: 'Saving agency settings is not available right now.',
  };
}

export async function listAdminInvitations() {
  return { data: [], error: null };
}

export async function sendAdminInvitation() {
  return {
    error: 'Sending admin invitations is not available right now.',
  };
}

export async function getAdminReports() {
  return { data: null, error: null };
}

export async function listAdminActivityLogs() {
  return { data: [], error: null };
}
