import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { formatDateOnly, formatTrainClass } from '../_shared/email/formatters.ts';
import { siteUrl } from '../_shared/site.ts';
import { renderTransactionalEmail } from '../_shared/email/templates.ts';
import { AgencyBrand, EmailContext } from '../_shared/email/types.ts';
import { isAuthorizedSchedulerRequest, timingSafeEqual } from '../_shared/scheduler.ts';
import { COMPANY } from '../_shared/brand.ts';
export { isAuthorizedSchedulerRequest, timingSafeEqual };

export const MAX_ATTEMPTS = 5;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB raw (~6.67 MB Base64)
const TICKET_BUCKET = 'confirmed-tickets';
// Tickets may also be stored as webp, but Brevo does not list it as an accepted attachment type and a
// rejected attachment fails the whole email. Those emails point to the booking dashboard instead.
const SUPPORTED_EXT_RE = /\.(pdf|jpe?g|png)$/i;

export { escapeHtml } from '../_shared/email/formatters.ts';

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
  if (error) throw new Error(`DB_UPDATE_FAILED:${error.message}`);
  if (!Array.isArray(data) || data.length !== 1) {
    throw new Error(`DB_UPDATE_ROW_MISMATCH:expected_1_got_${Array.isArray(data) ? data.length : 0}`);
  }
}

export async function loadTicketAttachments(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  ticket: { file_path?: string | null; file_name?: string | null } | null
): Promise<Array<{ name: string; content: string }>> {
  if (!ticket?.file_path || !ticket.file_name || !SUPPORTED_EXT_RE.test(ticket.file_name)) return [];
  const { data: blob, error } = await adminClient.storage.from(TICKET_BUCKET).download(ticket.file_path);
  if (error || !blob || blob.size <= 0 || blob.size > MAX_ATTACHMENT_BYTES) return [];
  return [{ name: ticket.file_name, content: arrayBufferToBase64(await blob.arrayBuffer()) }];
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const brevoKey = Deno.env.get('BREVO_API_KEY') ?? '';
  const fromEmail = Deno.env.get('EMAIL_FROM_ADDRESS') ?? '';
  const fromName = Deno.env.get('EMAIL_FROM_NAME') ?? COMPANY;
  const appBaseUrl = siteUrl();
  const schedulerSecret = Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '';

  if (!serviceKey || !isAuthorizedSchedulerRequest(req, schedulerSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  if (!brevoKey || !fromEmail) {
    return new Response(JSON.stringify({ error: 'Email provider not configured' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: settings } = await adminClient
    .from('agency_settings')
    .select('agency_name, email, phone, address')
    .limit(1)
    .maybeSingle();

  const brand: AgencyBrand = {
    name: settings?.agency_name || COMPANY,
    tagline: 'Your journey starts here.',
    email: settings?.email || '',
    phone: settings?.phone || '',
    address: settings?.address || '',
    websiteUrl: appBaseUrl,
    logoUrl: `${appBaseUrl}/favicon.png`,
  };

  const { data: events, error } = await adminClient.rpc('claim_email_outbox_batch', {
    p_batch_size: 10,
    p_stale_minutes: 5,
  });

  if (error) {
    return new Response(JSON.stringify({ error: 'QUEUE_UNAVAILABLE' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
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

    const { data: profile } = await adminClient
      .from('profiles')
      .select('full_name')
      .eq('id', ev.recipient_user_id)
      .maybeSingle();

    const { data: b } = ev.booking_id
      ? await adminClient
          .from('bookings')
          .select('booking_reference, travel_type, booking_type, train_number:train_number_or_name, train_class, boarding_station, source, destination, journey_date, passenger_count, status, flight')
          .eq('id', ev.booking_id)
          .maybeSingle()
      : { data: null };

    let attachments: Array<{ name: string; content: string }> = [];
    let ticketNumber: string | null = null;
    if ((ev.event_type === 'TICKET_AVAILABLE' || ev.event_type === 'TICKET_REPLACED') && ev.booking_id) {
      const { data: ticket } = await adminClient
        .from('tickets')
        .select('ticket_number, file_path, file_name')
        .eq('booking_id', ev.booking_id)
        .order('uploaded_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      ticketNumber = ticket?.ticket_number ?? null;
      attachments = await loadTicketAttachments(adminClient, ticket);
    }

    if (ev.event_type === 'PAYMENT_RECEIPT_READY') {
      const { data: receipt } = await adminClient.from('payment_receipts')
        .select('file_path,payments!inner(booking_id,customer_id)')
        .eq('id', ev.event_reference).eq('generation_state', 'ready').maybeSingle();
      const owner = receipt?.payments as unknown as { booking_id: string; customer_id: string } | null;
      const valid = receipt && owner?.booking_id === ev.booking_id && owner?.customer_id === ev.recipient_user_id;
      const { data: signed, error: signedError } = valid
        ? await adminClient.from('signed_receipt_documents').select('file_path')
          .eq('payment_receipt_id', ev.event_reference).eq('state', 'issued').maybeSingle()
        : { data: null, error: null };
      const path = signed?.file_path || receipt?.file_path;
      const { data: blob, error: downloadError } = valid
        && path && !signedError && (signed?.file_path || !path.startsWith('signed/'))
        ? await adminClient.storage.from('payment-receipts').download(path)
        : { data: null, error: true };
      if (downloadError || !blob || blob.size > MAX_ATTACHMENT_BYTES) {
        await updateOutboxRow(adminClient, ev.id, {
          status: ev.attempt_count >= MAX_ATTEMPTS ? 'failed' : 'pending',
          next_retry_at: computeNextRetryIso(ev.attempt_count), last_error: 'RECEIPT_UNAVAILABLE',
        });
        failed++;
        continue;
      }
      attachments = [{ name: 'payment-receipt.pdf', content: arrayBufferToBase64(await blob.arrayBuffer()) }];
    }

    const { data: q } = ev.event_type === 'QUOTATION_RECEIVED' && ev.booking_id
      ? await adminClient.from('quotations').select('amount, service_charge, discount, total_amount, currency, valid_until, offer').eq('booking_id', ev.booking_id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      : { data: null };

    const { data: p } = (ev.event_type === 'PAYMENT_RECEIPT_SUBMITTED' || ev.event_type === 'PAYMENT_VERIFIED' || ev.event_type === 'PAYMENT_RECEIPT_READY' || ev.event_type === 'PAYMENT_REJECTED') && ev.booking_id
      ? await adminClient.from('payments').select('amount, currency, utr_number, created_at, verified_at, rejection_reason').eq('booking_id', ev.booking_id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      : { data: null };

    const { data: r } = (ev.event_type === 'REFUND_INITIATED' || ev.event_type === 'REFUND_COMPLETED') && ev.booking_id
      ? await adminClient.from('refunds').select('amount_due, refund_amount, currency, reason, created_at, refund_date, refund_utr, locked_at').eq('booking_id', ev.booking_id).limit(1).maybeSingle()
      : { data: null };

    const { data: refundCase } = ev.event_type === 'REFUND_CASE_UPDATE'
      ? await adminClient.from('refund_cases').select('id,status,customer_id,requested_paise,currency,reason,payment_id').eq('id', ev.event_reference).maybeSingle()
      : { data: null };
    const { data: refundPayment } = refundCase?.payment_id && refundCase.customer_id !== ev.recipient_user_id
      ? await adminClient.from('payments').select('utr_number').eq('id', refundCase.payment_id).maybeSingle() : { data: null };
    const ctx: EmailContext = {
      refundCase: refundCase ? { id: refundCase.id, status: refundCase.status, admin: refundCase.customer_id !== ev.recipient_user_id,
        amount: Number(refundCase.requested_paise) / 100, currency: refundCase.currency, reason: refundCase.reason,
        paymentReference: refundPayment?.utr_number } : null,
      eventType: ev.event_type,
      bookingId: ev.booking_id,
      customerName: profile?.full_name ?? null,
      brand,
      journey: {
        bookingReference: b?.booking_reference ?? '',
        travelType: b?.travel_type ?? 'Travel',
        bookingType: b?.booking_type ?? null,
        trainNumber: b?.train_number ?? null,
        trainClass: formatTrainClass(b?.train_class),
        boardingStation: b?.boarding_station ?? null,
        flight: b?.flight ?? null,
        source: b?.source ?? '',
        destination: b?.destination ?? '',
        journeyDate: formatDateOnly(b?.journey_date),
        passengerCount: b?.passenger_count ?? 1,
        statusLabel: String(b?.status ?? ev.event_type).replace(/_/g, ' '),
      },
      quotation: q ? { amount: Number(q.amount), serviceCharge: Number(q.service_charge), discount: Number(q.discount), totalAmount: Number(q.total_amount), currency: q.currency, validUntil: q.valid_until, offer: q.offer } : null,
      payment: p ? { amount: Number(p.amount), currency: p.currency, utrNumber: p.utr_number, submittedAt: p.created_at, verifiedAt: p.verified_at, rejectionReason: p.rejection_reason } : null,
      ticket: (ev.event_type === 'TICKET_AVAILABLE' || ev.event_type === 'TICKET_REPLACED') ? { ticketNumber, hasAttachment: attachments.length > 0 } : null,
      refund: r ? { amountDue: Number(r.amount_due), refundAmount: r.refund_amount ? Number(r.refund_amount) : null, currency: r.currency, reason: r.reason, initiatedAt: r.created_at, refundDate: r.refund_date, refundUtr: r.refund_utr, upiLocked: Boolean(r.locked_at) } : null,
    };

    const { subject, htmlContent, textContent } = renderTransactionalEmail(ctx);
    const payload: Record<string, unknown> = {
      sender: { name: fromName, email: fromEmail },
      to: [{ email: toEmail }],
      subject,
      htmlContent,
      textContent,
    };
    if (attachments.length > 0) payload.attachment = attachments;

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
