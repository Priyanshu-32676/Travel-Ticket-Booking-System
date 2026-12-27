import { format, isValid, parseISO } from 'date-fns';

export function formatDate(value, pattern = 'dd MMM yyyy') {
  if (!value) return '';
  const date = typeof value === 'string' ? parseISO(value) : new Date(value);
  if (!isValid(date)) return '';
  return format(date, pattern);
}

export function formatDateTime(value) {
  return formatDate(value, 'dd MMM yyyy, hh:mm a');
}

export function formatCurrency(amount, currency = 'INR') {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '';
  }
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

/**
 * Normalize a mobile number to international E.164 format (+91 default).
 * Returns null if the input does not contain a valid phone number.
 */
export function normalizePhoneE164(rawInput, defaultCountryCode = '+91') {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim().replace(/[\s\-().]/g, '');
  if (!trimmed) return null;

  if (trimmed.startsWith('+')) {
    return /^\+[1-9]\d{7,14}$/.test(trimmed) ? trimmed : null;
  }

  const digits = trimmed.replace(/^0+/, '');
  if (/^\d{10}$/.test(digits) && defaultCountryCode === '+91') {
    return `+91${digits}`;
  }

  if (/^[1-9]\d{7,14}$/.test(digits)) {
    return `+${digits}`;
  }

  return null;
}

export function looksLikeEmail(value) {
  return typeof value === 'string' && value.includes('@');
}
