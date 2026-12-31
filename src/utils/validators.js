import { normalizePhoneE164 } from './formatters';

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

export function isValidPhone(phone) {
  return Boolean(normalizePhoneE164(phone));
}

// The passwords that are tried first in every attack. Supabase checks leaked passwords only on a paid plan.
const COMMON = /^(.)\1+$|^(password|passw0rd|p@ssw0rd|qwerty|qwertyuiop|iloveyou|welcome|admin|administrator|india|bharat|yatrasetu|yaarido|ridemate|letmein|abc|abcd|asdfghjkl|krishna|ganesh|sairam|jaishriram|computer)[@#!._-]?\d*[@#!._-]?$|^(0?123456789?0?|0?987654321?0?|1234567890|12341234|11223344|1q2w3e4r(5t)?|1qaz2wsx|a1b2c3d4)$/i;

export function validatePassword(password) {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (COMMON.test(password)) {
    return 'This password is too easy to guess. Choose another one, for example three words that do not belong together.';
  }
  return '';
}
