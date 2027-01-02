import { format, isValid, parseISO } from 'date-fns';

export function formatDate(value, pattern = 'dd MMM yyyy') {
  if (!value) return '';
  const date = typeof value === 'string' ? parseISO(value) : new Date(value);
  if (!isValid(date)) return '';
  return format(date, pattern);
}

export function formatDateTime(value) {
  return formatIndiaDateTime(value);
}

export function formatIndiaDate(value) {
  if (!value) return '';
  const date = typeof value === 'string' ? parseISO(value) : new Date(value);
  if (!isValid(date)) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatIndiaDateTime(value) {
  if (!value) return '';
  const date = typeof value === 'string' ? parseISO(value) : new Date(value);
  if (!isValid(date)) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(date);
}

export function formatINR(amount) {
  return formatCurrency(amount, 'INR');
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

const BOOKING_STATUS_META = {
  request_submitted: { label: 'Request submitted', variant: 'info' },
  under_review: { label: 'Under review', variant: 'info' },
  quotation_sent: { label: 'Quotation sent', variant: 'warning' },
  quotation_rejected: { label: 'Quotation rejected', variant: 'danger' },
  payment_pending: { label: 'Payment pending', variant: 'warning' },
  receipt_submitted: { label: 'Receipt submitted', variant: 'info' },
  payment_verification: { label: 'Payment verification', variant: 'info' },
  payment_rejected: { label: 'Payment rejected', variant: 'danger' },
  payment_verified: { label: 'Payment verified', variant: 'success' },
  booking_in_progress: { label: 'Booking in progress', variant: 'info' },
  confirmed: { label: 'Confirmed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
  refund_processing: { label: 'Refund processing', variant: 'warning' },
  refunded: { label: 'Refunded', variant: 'neutral' },
};

export function getBookingStatusMeta(status) {
  if (!status) return { label: 'Unknown', variant: 'neutral' };
  return (
    BOOKING_STATUS_META[status] || {
      label: status.replace(/_/g, ' '),
      variant: 'neutral',
    }
  );
}
