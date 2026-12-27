import { normalizePhoneE164 } from './formatters';

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

export function isValidPhone(phone) {
  return Boolean(normalizePhoneE164(phone));
}

export function validatePassword(password) {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  return '';
}
