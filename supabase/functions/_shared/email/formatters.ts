import { NETLIFY_SITE } from '../site.ts';
const TRAIN_CLASS_MAP: Record<string, string> = {
  '1A': 'First AC (1A)',
  '2A': 'AC Two Tier (2A)',
  '3A': 'AC Three Tier (3A)',
  '3E': 'AC Three Tier Economy (3E)',
  'CC': 'AC Chair Car (CC)',
  'EC': 'Executive Chair Car (EC)',
  'SL': 'Sleeper Class (SL)',
  '2S': 'Second Sitting (2S)',
};

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `INR ${safeAmount.toFixed(2)}`;
  }
}

export function formatIstDateTime(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return 'N/A';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return 'N/A';
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${formatted.replace('am', 'AM').replace('pm', 'PM')} IST`;
}

export function formatDateOnly(dateStr: string | null | undefined): string {
  if (!dateStr) return 'N/A';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (match) {
    const [, y, m, d] = match;
    const utc = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(utc);
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatTrainClass(code: string | null | undefined): string {
  if (!code) return '';
  const upper = code.trim().toUpperCase();
  return TRAIN_CLASS_MAP[upper] ?? escapeHtml(code);
}

export function maskUtr(utr: string | null | undefined): string {
  if (!utr) return 'N/A';
  const clean = utr.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function sanitizeAppUrl(baseUrl: string, path = ''): string {
  const fallback = NETLIFY_SITE;
  try {
    const parsed = new URL(baseUrl || fallback);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${parsed.origin}${path ? cleanPath : ''}`;
  } catch {
    return fallback;
  }
}

const STATUS_LABELS: Record<string, string> = {
  BOOKING_REQUEST_RECEIVED: 'Request Received',
  QUOTATION_RECEIVED: 'Quotation Ready',
  PAYMENT_RECEIPT_SUBMITTED: 'Verification Pending',
  PAYMENT_VERIFIED: 'Payment Verified',
  PAYMENT_REJECTED: 'Payment Rejected',
  BOOKING_CONFIRMED: 'Confirmed',
  TICKET_AVAILABLE: 'Ticket Ready',
  TICKET_REPLACED: 'Updated Ticket',
  BOOKING_CANCELLED: 'Cancelled',
  REFUND_INITIATED: 'Refund Processing',
  REFUND_COMPLETED: 'Refund Completed',
};

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Update';
  const upper = status.trim().toUpperCase();
  if (STATUS_LABELS[upper]) return STATUS_LABELS[upper];
  return status
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
