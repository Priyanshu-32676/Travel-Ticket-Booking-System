import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';

export const MAX_ATTEMPTS = 5;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB raw (~6.67 MB Base64)
const SUPPORTED_EXT_RE = /\.(pdf|jpe?g|png|webp)$/i;

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function computeNextRetryIso(attemptCount: number, nowMs = Date.now()): string {
  const delaySec = Math.min(3600, Math.pow(2, Math.max(1, attemptCount)) * 60);
  return new Date(nowMs + delaySec * 1000).toISOString();
}

export function renderEmailTemplate(
  eventType: string,
  bookingRef: string,
  appBaseUrl: string,
  bookingId?: string | null,
  hasAttachment = false,
  supportEmail = 'yatrasetutravels30@gmail.com'
) {
  const safeRef = escapeHtml(bookingRef || 'Booking');
  const bookingUrl = bookingId ? `${appBaseUrl}/customer/bookings/${bookingId}` : `${appBaseUrl}/customer/bookings`;
  const subjects: Record<string, string> = {
    BOOKING_REQUEST_RECEIVED: `Booking Request Received - ${safeRef}`,
    QUOTATION_RECEIVED: `Quotation Ready for Payment - ${safeRef}`,
    PAYMENT_RECEIPT_SUBMITTED: `Payment Receipt Submitted - ${safeRef}`,
    PAYMENT_VERIFIED: `Payment Verified - ${safeRef}`,
    PAYMENT_REJECTED: `Payment Rejected - Action Required - ${safeRef}`,
    BOOKING_CONFIRMED: `Booking Confirmed - ${safeRef}`,
    TICKET_AVAILABLE: `Your Ticket is Ready - ${safeRef}`,
    TICKET_REPLACED: `Updated Ticket Available - ${safeRef}`,
    BOOKING_CANCELLED: `Booking Cancelled - ${safeRef}`,
    REFUND_INITIATED: `Refund Initiated - ${safeRef}`,
    REFUND_COMPLETED: `Refund Completed - ${safeRef}`,
  };
  const subject = subjects[eventType] ?? `Booking Update - ${safeRef}`;
  const attachmentNote =
    (eventType === 'TICKET_AVAILABLE' || eventType === 'TICKET_REPLACED')
      ? hasAttachment
        ? '<p>Your ticket is attached to this email. You can also download it anytime from your booking page.</p>'
        : '<p>Please log in to your booking page to download your ticket securely.</p>'
      : '';
  const htmlContent = `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;">
    <h2>YatraSetu Travels</h2>
    <p>Update for booking <strong>${safeRef}</strong>: <strong>${escapeHtml(eventType.replace(/_/g, ' '))}</strong>.</p>
    ${attachmentNote}
    <p><a href="${escapeHtml(bookingUrl)}">View Booking Details</a></p>
    <p style="color:#64748b;font-size:12px;">Need help? Contact us at <a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a>.</p>
  </div>`;
  return { subject, htmlContent };
}

export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

export function isAuthorizedSchedulerRequest(
  req: Request,
  schedulerSecret: string
): boolean {
  if (!schedulerSecret) return false;
  const headerSecret = req.headers.get('x-scheduler-secret') ?? '';
  if (!headerSecret) return false;
  return timingSafeEqual(headerSecret, schedulerSecret);
}

export async function updateOutboxRow(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  const { data, error } = await adminClient
    .from('email_outbox')
    .update(patch)
    .eq('id', id)
    .select('id');
  if (error) {
    throw new Error(`DB_UPDATE_FAILED:${error.message}`);
  }
  if (!Array.isArray(data) || data.length !== 1) {
    throw new Error(`DB_UPDATE_ROW_MISMATCH:expected_1_got_${Array.isArray(data) ? data.length : 0}`);
  }
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const brevoKey = Deno.env.get('BREVO_API_KEY') ?? '';
  const fromEmail = Deno.env.get('EMAIL_FROM_ADDRESS') ?? '';
  const fromName = Deno.env.get('EMAIL_FROM_NAME') ?? 'YatraSetu Travels';
  const appBaseUrl = Deno.env.get('APP_BASE_URL') ?? 'https://yatrasetu-travels.netlify.app';

  const schedulerSecret = Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '';
  if (!serviceKey || !isAuthorizedSchedulerRequest(req, schedulerSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  if (!brevoKey || !fromEmail) {
    return new Response(JSON.stringify({ error: 'Email provider not configured' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: settings } = await adminClient.from('agency_settings').select('email').limit(1).maybeSingle();
  const supportEmail = settings?.email || 'yatrasetutravels30@gmail.com';

  const { data: events, error } = await adminClient.rpc('claim_email_outbox_batch', {
    p_batch_size: 10,
    p_stale_minutes: 5,
  });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  let sent = 0;
  let failed = 0;
  for (const ev of events ?? []) {
    const { data: userData } = await adminClient.auth.admin.getUserById(ev.recipient_user_id);
    const toEmail = userData?.user?.email;
    if (!toEmail) {
      await updateOutboxRow(adminClient, ev.id, { status: 'failed', last_error: 'NO_RECIPIENT_EMAIL' });
      failed++;
      continue;
    }

    let bookingRef = ev.booking_id ?? '';
    if (ev.booking_id) {
      const { data: b } = await adminClient.from('bookings').select('booking_reference').eq('id', ev.booking_id).maybeSingle();
      if (b?.booking_reference) bookingRef = b.booking_reference;
    }

    let attachments: Array<{ name: string; content: string }> = [];
    if ((ev.event_type === 'TICKET_AVAILABLE' || ev.event_type === 'TICKET_REPLACED') && ev.booking_id) {
      const { data: ticket } = await adminClient
        .from('tickets')
        .select('file_path, file_name')
        .eq('booking_id', ev.booking_id)
        .order('uploaded_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (ticket?.file_path && ticket?.file_name && SUPPORTED_EXT_RE.test(ticket.file_name)) {
        const { data: fileBlob, error: dlError } = await adminClient.storage.from('tickets').download(ticket.file_path);
        if (!dlError && fileBlob && fileBlob.size > 0 && fileBlob.size <= MAX_ATTACHMENT_BYTES) {
          const buf = await fileBlob.arrayBuffer();
          attachments = [{ name: ticket.file_name, content: arrayBufferToBase64(buf) }];
        }
      }
    }

    const { subject, htmlContent } = renderEmailTemplate(ev.event_type, bookingRef, appBaseUrl, ev.booking_id, attachments.length > 0, supportEmail);
    const payload: Record<string, unknown> = {
      sender: { name: fromName, email: fromEmail },
      to: [{ email: toEmail }],
      subject,
      htmlContent,
    };
    if (attachments.length > 0) {
      payload.attachment = attachments;
    }

    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': String(ev.idempotency_key ?? ev.id),
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        await updateOutboxRow(adminClient, ev.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
          provider_message_id: body?.messageId ?? null,
          last_error: null,
        });
        sent++;
      } else {
        const permanent = ev.attempt_count >= MAX_ATTEMPTS;
        await updateOutboxRow(adminClient, ev.id, {
          status: permanent ? 'failed' : 'pending',
          next_retry_at: computeNextRetryIso(ev.attempt_count),
          last_error: `HTTP_${res.status}`,
        });
        failed++;
      }
    } catch (err) {
      const permanent = ev.attempt_count >= MAX_ATTEMPTS;
      await updateOutboxRow(adminClient, ev.id, {
        status: permanent ? 'failed' : 'pending',
        next_retry_at: computeNextRetryIso(ev.attempt_count),
        last_error: err instanceof Error ? err.message : 'NETWORK_ERROR',
      }).catch(() => {});
      failed++;
    }
  }

  return new Response(JSON.stringify({ processed: (events ?? []).length, sent, failed }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
