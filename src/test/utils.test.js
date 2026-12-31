import { describe, expect, it } from 'vitest';
import { toFriendlyError } from '../utils/errorMessages';
import {
  formatINR,
  getBookingStatusMeta,
  normalizePhoneE164,
} from '../utils/formatters';
import { isValidEmail, isValidPhone, validatePassword } from '../utils/validators';

describe('formatters', () => {
  it('normalizes Indian 10-digit numbers to +91 E.164', () => {
    expect(normalizePhoneE164('9876543210')).toBe('+919876543210');
    expect(normalizePhoneE164('098765 43210')).toBe('+919876543210');
    expect(normalizePhoneE164('+919876543210')).toBe('+919876543210');
    expect(normalizePhoneE164('12345')).toBeNull();
  });

  it('formats INR amounts with rupee symbol', () => {
    expect(formatINR(1500)).toContain('₹');
    expect(formatINR(1500)).toContain('1,500');
  });

  it('maps all 12 documented booking statuses to readable labels', () => {
    const statuses = [
      'request_submitted',
      'under_review',
      'quotation_sent',
      'quotation_rejected',
      'payment_pending',
      'receipt_submitted',
      'payment_verification',
      'payment_rejected',
      'payment_verified',
      'booking_in_progress',
      'confirmed',
      'cancelled',
    ];
    for (const s of statuses) {
      const meta = getBookingStatusMeta(s);
      expect(meta.label).toBeTruthy();
      expect(meta.label).not.toContain('_');
    }
  });
});

describe('validators', () => {
  it('validates emails and phones', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('invalid')).toBe(false);
    expect(isValidPhone('9876543210')).toBe(true);
    expect(isValidPhone('abc')).toBe(false);
    expect(validatePassword('1234567')).not.toBe('');
    expect(validatePassword('12345678')).not.toBe(''); // long enough, but the first one that is tried
    expect(validatePassword('rk72-pul')).toBe('');
  });
});

describe('errorMessages', () => {
  it('maps all backend contract error codes to friendly messages', () => {
    const codes = [
      'AUTH_REQUIRED',
      'FORBIDDEN_ROLE',
      'NOT_FOUND',
      'INVALID_STATUS_TRANSITION',
      'QUOTATION_EXPIRED',
      'DUPLICATE_UTR',
      'VALIDATION_ERROR',
    ];
    for (const code of codes) {
      const msg = toFriendlyError({ message: `P0001: ${code}` });
      expect(msg).not.toContain('P0001');
      expect(msg).not.toBe('Something went wrong. Please try again.');
    }
  });
});
