// Quotation and payment operations will be wired to Supabase tables, RPCs,
// and storage buckets once docs/DATABASE_SCHEMA.md, docs/BACKEND_CONTRACT.md,
// and docs/SECURITY_RULES.md are provided.

export async function respondToQuotation() {
  return {
    data: null,
    error: 'Quotation responses cannot be submitted right now. Please try again later.',
  };
}

export async function submitPaymentProof() {
  return {
    data: null,
    error: 'Payment submission is not available right now. Please try again later.',
  };
}

export async function getTicketSignedUrl() {
  return {
    url: null,
    error: 'Ticket download is not available right now.',
  };
}
