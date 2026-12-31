// When was this person last active? AuthContext signs out after 15 minutes without a sign of life.
export const LAST_ACTIVITY_STORAGE_KEY = 'yatrasetu_last_activity_at';
// A driver who shares the position does not touch the phone, and must stay signed in until the ride ends.
export function keepSignedIn() {
  try { localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now())); } catch { /* private window */ }
}
