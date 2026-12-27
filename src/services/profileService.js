// Profile updates will be wired to the authorized Supabase profile table
// and Supabase Auth once docs/DATABASE_SCHEMA.md and docs/BACKEND_CONTRACT.md arrive.

export async function getMyProfile() {
  return {
    data: null,
    error: null,
  };
}

export async function updateMyProfile() {
  return {
    data: null,
    error: 'Profile updates are not available right now. Please try again later.',
  };
}
