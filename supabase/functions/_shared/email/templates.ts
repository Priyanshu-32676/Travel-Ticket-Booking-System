import { escapeHtml, formatCurrency, formatIstDateTime, maskUtr, sanitizeAppUrl } from './formatters.ts';
import { renderAlertBox, renderButton, renderJourneyCard, renderKeyValueTable } from './components.ts';
import { offerRows } from './flight.ts';
import { renderEmailLayout } from './layout.ts';
import { EmailContext, RenderedEmail } from './types.ts';

function buildSubject(prefix: string, ref: string): string {
  return ref ? `${prefix} | ${ref}` : prefix;
}

export function renderTransactionalEmail(ctx: EmailContext): RenderedEmail {
  const ref = ctx.journey.bookingReference?.trim() || '';
  const bookingPath = ctx.bookingId ? `/customer/bookings/${ctx.bookingId}` : '/customer/bookings';
  const actionUrl = sanitizeAppUrl(ctx.brand.websiteUrl, ctx.eventType === 'BUS_OPEN' ? '/bus' : bookingPath);
  const journeyHtml = renderJourneyCard(ctx.journey);
  const safeName = ctx.customerName?.trim() || 'Customer';

  let subject = buildSubject('Booking Update', ref);
  let preheader = 'Update on your travel booking.';
  let heading = 'Booking Update';
  let badgeLabel = ctx.journey.statusLabel || 'Update';
  let badgeTone: 'blue' | 'amber' | 'green' | 'red' = 'blue';
  let bodyHtml = '';
  let textSummary = '';

  switch (ctx.eventType) {
    case 'REFUND_CASE_UPDATE': {
      const status = (ctx.refundCase?.status || 'Updated').replace(/_/g, ' ');
      const url = sanitizeAppUrl(ctx.brand.websiteUrl, ctx.refundCase?.admin ? '/admin/refunds' : '/customer/refunds');
      subject = buildSubject('Refund case update', ref); heading = 'Refund case update';
      preheader = 'A refund case has been updated.'; badgeLabel = status; badgeTone = 'blue';
      textSummary = `Refund case ${ctx.refundCase?.id || ''}: ${status}. View the refund dashboard for details.`;
      const details = ctx.refundCase?.admin ? renderKeyValueTable([
        ['Case', ctx.refundCase.id], ['Payment reference', ctx.refundCase.paymentReference || 'Unverified'],
        ['Requested amount', formatCurrency(ctx.refundCase.amount || 0, ctx.refundCase.currency || 'INR')],
        ['Reason', (ctx.refundCase.reason || '').replace(/_/g, ' ')],
      ]) : '';
      bodyHtml = `<p>${escapeHtml(textSummary)}</p>${details}${journeyHtml}${renderButton('View refund dashboard', url, 'primary')}`;
      break;
    }
    case 'BOOKING_REQUEST_RECEIVED': {
      subject = buildSubject('Booking Request Received', ref);
      preheader = 'We have received your travel request and will review availability shortly.';
      heading = "We've received your booking request!";
      badgeLabel = 'Request Received';
      badgeTone = 'blue';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Thank you for choosing ${escapeHtml(ctx.brand.name)}. We have successfully received your booking request. Our team will review ticket availability and send you a quotation.</p>
        ${journeyHtml}
        <h3 style="margin:18px 0 8px 0;font-size:15px;color:#0F172A;">What happens next?</h3>
        <ol style="margin:0 0 12px 0;padding-left:20px;font-size:14px;line-height:1.6;color:#334155;">
          <li>Our team checks ticket availability.</li>
          <li>You receive a quotation with payment details.</li>
          <li>You pay if you agree with the quotation.</li>
          <li>We verify your payment and process your booking.</li>
          <li>Your confirmed ticket is delivered by email.</li>
        </ol>
        ${renderAlertBox('No payment is required at this stage.', 'info')}
        ${renderButton('View Booking Details', actionUrl, 'primary')}
      `;
      textSummary = `We have received your booking request (${ref || 'N/A'}). No payment is required at this stage.`;
      break;
    }

    case 'QUOTATION_RECEIVED': {
      subject = buildSubject('Your Quotation Is Ready', ref);
      preheader = 'Review your fare breakdown and complete payment before the quotation expires.';
      heading = 'Your travel quotation is ready';
      badgeLabel = 'Quotation Ready';
      badgeTone = 'blue';
      const q = ctx.quotation;
      const cur = q?.currency || 'INR';
      const fareHtml = q
        ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;border:2px solid #1E40AF;border-radius:8px;background-color:#EFF6FF;">
            <tr><td style="padding:12px 16px;font-size:14px;color:#334155;">Ticket Fare</td><td align="right" style="padding:12px 16px;font-size:14px;font-weight:600;color:#0F172A;">${escapeHtml(formatCurrency(q.amount, cur))}</td></tr>
            <tr><td style="padding:4px 16px 12px 16px;font-size:14px;color:#334155;border-bottom:1px solid #BFDBFE;">Service Charge</td><td align="right" style="padding:4px 16px 12px 16px;font-size:14px;font-weight:600;color:#0F172A;border-bottom:1px solid #BFDBFE;">${escapeHtml(formatCurrency(q.serviceCharge, cur))}</td></tr>
            ${q.discount ? `<tr><td style="padding:12px 16px 0 16px;font-size:14px;color:#047857;">Offer Discount</td><td align="right" style="padding:12px 16px 0 16px;font-size:14px;font-weight:600;color:#047857;">-${escapeHtml(formatCurrency(q.discount, cur))}</td></tr>` : ''}
            <tr><td style="padding:12px 16px;font-size:16px;font-weight:800;color:#172554;">Total Payable</td><td align="right" style="padding:12px 16px;font-size:18px;font-weight:800;color:#172554;">${escapeHtml(formatCurrency(q.totalAmount, cur))}</td></tr>
            ${q.validUntil ? `<tr><td colspan="2" style="padding:0 16px 12px 16px;font-size:12px;color:#B45309;font-weight:600;">Valid until: ${escapeHtml(formatIstDateTime(q.validUntil))}</td></tr>` : ''}
          </table>`
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">If you agree with this quotation, accept it and pay in your booking dashboard before it expires.</p>
        ${fareHtml}
        ${q?.offer ? renderKeyValueTable(offerRows(q.offer)) : ''}
        ${journeyHtml}
        ${renderAlertBox('Pay only through the official booking dashboard. Payment does not guarantee ticket availability. Never share your UPI PIN or OTP.', 'warning')}
        ${renderButton('View Quotation & Pay', actionUrl, 'accent')}
      `;
      textSummary = `Your quotation is ready (${ref || 'N/A'}). Total payable: ${q ? formatCurrency(q.totalAmount, cur) : 'See dashboard'}.`;
      break;
    }

    case 'PAYMENT_RECEIPT_SUBMITTED': {
      subject = buildSubject('Payment Receipt Received', ref);
      preheader = 'We have received your payment receipt and started verification.';
      heading = 'Your payment is under verification';
      badgeLabel = 'Verification Pending';
      badgeTone = 'amber';
      const p = ctx.payment;
      const payTable = p
        ? renderKeyValueTable([
            ['Amount Submitted', formatCurrency(p.amount, p.currency)],
            ['UTR Reference', maskUtr(p.utrNumber)],
            ['Submitted At', formatIstDateTime(p.submittedAt)],
          ])
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">We have received your payment receipt. Our team will verify the transaction and update your booking.</p>
        ${payTable}
        ${journeyHtml}
        ${renderAlertBox('Please do not make another payment while verification is in progress.', 'warning')}
        ${renderButton('Track Payment Status', actionUrl, 'primary')}
      `;
      textSummary = `Payment receipt received (${ref || 'N/A'}). Please do not make another payment while verification is in progress.`;
      break;
    }

    case 'PAYMENT_RECEIPT_READY': {
      subject = buildSubject('Your Digital Payment Receipt', ref);
      preheader = 'Your payment receipt is attached.';
      heading = 'Payment received';
      badgeLabel = 'Paid';
      badgeTone = 'green';
      const p = ctx.payment;
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Your payment has been received successfully. Your digital payment receipt is attached.</p>
        ${p ? renderKeyValueTable([['Amount paid', formatCurrency(p.amount, p.currency)]]) : ''}
        ${journeyHtml}
        ${renderAlertBox('Your ticket will be confirmed separately after our team processes the booking.', 'info')}
        ${renderButton('View Booking', actionUrl, 'primary')}
      `;
      textSummary = 'Your payment has been received. Your digital receipt is attached. Ticket confirmation will follow separately.';
      break;
    }

    case 'PAYMENT_VERIFIED': {
      subject = buildSubject('Payment Verified', ref);
      preheader = 'Your payment is verified. Our team is now processing your booking.';
      heading = 'Your payment has been verified!';
      badgeLabel = 'Payment Verified';
      badgeTone = 'green';
      const p = ctx.payment;
      const payTable = p
        ? renderKeyValueTable([
            ['Verified Amount', formatCurrency(p.amount, p.currency)],
            ['Verified At', formatIstDateTime(p.verifiedAt)],
          ])
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Your payment has been successfully verified. Our team will now proceed with your booking.</p>
        ${payTable}
        ${journeyHtml}
        ${renderAlertBox('Your ticket is not yet confirmed. You will receive a separate update once the booking is confirmed.', 'info')}
        ${renderButton('Track My Booking', actionUrl, 'primary')}
      `;
      textSummary = `Your payment has been verified (${ref || 'N/A'}). Your ticket is not yet confirmed.`;
      break;
    }

    case 'PAYMENT_REJECTED': {
      subject = buildSubject('Payment Verification Update', ref);
      preheader = 'Action required: we were unable to verify your payment receipt.';
      heading = 'Action required for your payment';
      badgeLabel = 'Payment Rejected';
      badgeTone = 'red';
      const p = ctx.payment;
      const payTable = p
        ? renderKeyValueTable([
            ['Submitted Amount', formatCurrency(p.amount, p.currency)],
            ['Reason', p.rejectionReason || 'Verification failed. Please check your receipt and UTR.'],
          ])
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">We were unable to verify your payment receipt. Please review the details below and submit the correct payment information.</p>
        ${payTable}
        ${journeyHtml}
        ${renderAlertBox('If your account has already been debited, please contact our support team before making another payment.', 'danger')}
        ${renderButton('Review & Resubmit Receipt', actionUrl, 'accent')}
      `;
      textSummary = `Payment verification update (${ref || 'N/A'}): ${p?.rejectionReason || 'Please review and resubmit.'}`;
      break;
    }

    case 'BOOKING_CONFIRMED': {
      subject = buildSubject('Booking Confirmed', ref);
      preheader = 'Great news! Your travel booking has been confirmed.';
      heading = 'Your booking is confirmed!';
      badgeLabel = 'Confirmed';
      badgeTone = 'green';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Your booking has been confirmed. We will email your ticket separately once it is uploaded.</p>
        ${journeyHtml}
        ${renderButton('View Confirmed Booking', actionUrl, 'primary')}
      `;
      textSummary = `Your booking (${ref || 'N/A'}) is confirmed. Your ticket will be emailed separately once uploaded.`;
      break;
    }

    case 'TICKET_AVAILABLE': {
      subject = buildSubject('Your Travel Ticket Is Ready', ref);
      preheader = 'Your confirmed travel ticket is ready.';
      heading = 'Your ticket is ready!';
      badgeLabel = 'Ticket Ready';
      badgeTone = 'green';
      const hasAtt = Boolean(ctx.ticket?.hasAttachment);
      const tktNote = hasAtt
        ? 'Your confirmed ticket is attached to this email. Please download it and keep a copy available during your journey.'
        : 'Your confirmed ticket is available securely in your booking dashboard.';
      const tktTable = ctx.ticket?.ticketNumber
        ? renderKeyValueTable([['Ticket / PNR Number', ctx.ticket.ticketNumber]])
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">${escapeHtml(tktNote)}</p>
        ${tktTable}
        ${journeyHtml}
        ${renderAlertBox('Travel reminders: Carry a valid government-issued photo ID, verify passenger details, and check departure information before travelling.', 'info')}
        ${renderButton('View & Download Ticket', actionUrl, 'primary')}
      `;
      textSummary = `Your ticket is ready (${ref || 'N/A'}). ${tktNote}`;
      break;
    }

    case 'TICKET_REPLACED': {
      subject = buildSubject('Important: Updated Travel Ticket', ref);
      preheader = 'An updated ticket has been issued for your booking.';
      heading = 'Your ticket has been updated';
      badgeLabel = 'Updated Ticket';
      badgeTone = 'amber';
      const hasAtt = Boolean(ctx.ticket?.hasAttachment);
      const tktTable = ctx.ticket?.ticketNumber
        ? renderKeyValueTable([['Latest Ticket / PNR', ctx.ticket.ticketNumber]])
        : '';
      bodyHtml = `
        ${renderAlertBox('Please use the latest ticket provided with this update. Disregard the previously issued ticket.', 'warning')}
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">${hasAtt ? 'The latest replacement ticket is attached to this email.' : 'The latest replacement ticket is available securely in your booking dashboard.'}</p>
        ${tktTable}
        ${journeyHtml}
        ${renderButton('Download Updated Ticket', actionUrl, 'accent')}
      `;
      textSummary = `Important: Updated ticket issued (${ref || 'N/A'}). Please use the latest ticket and disregard the previous one.`;
      break;
    }

    case 'BOOKING_CANCELLED': {
      subject = buildSubject('Booking Cancelled', ref);
      preheader = 'Your travel booking has been cancelled.';
      heading = 'Your booking has been cancelled';
      badgeLabel = 'Cancelled';
      badgeTone = 'red';
      const c = ctx.cancellation;
      const cancelTable = renderKeyValueTable([
        ['Cancelled At', formatIstDateTime(c?.cancelledAt)],
        ['Reason', c?.reason || 'Cancelled as requested / unavailable.'],
      ]);
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Your booking has been cancelled.</p>
        ${cancelTable}
        ${journeyHtml}
        ${renderButton('View Booking Details', actionUrl, 'primary')}
      `;
      textSummary = `Your booking (${ref || 'N/A'}) has been cancelled.`;
      break;
    }

    case 'REFUND_INITIATED': {
      subject = buildSubject('Refund Initiated', ref);
      preheader = 'Your refund process has been initiated.';
      heading = 'Your refund is being processed';
      badgeLabel = 'Refund Processing';
      badgeTone = 'amber';
      const r = ctx.refund;
      const cur = r?.currency || 'INR';
      const refTable = r
        ? renderKeyValueTable([
            ['Refund Amount Due', formatCurrency(r.amountDue, cur)],
            ['Reason', r.reason || 'Ticket unavailable'],
            ['Initiated At', formatIstDateTime(r.initiatedAt)],
            ['Refund Status', r.status || 'Processing'],
          ])
        : '';
      const upiPrompt = r?.upiLocked
        ? 'Your refund destination is locked and our team is processing the transfer.'
        : 'Please provide your refund UPI ID securely through your booking dashboard.';
      const btnLabel = r?.upiLocked ? 'Track Refund Status' : 'Provide Refund Details';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Unfortunately, we were unable to confirm your requested ticket. Your refund process has been initiated.</p>
        ${refTable}
        ${journeyHtml}
        ${renderAlertBox(upiPrompt, 'info')}
        ${renderButton(btnLabel, actionUrl, 'accent')}
      `;
      textSummary = `Refund initiated (${ref || 'N/A'}). ${upiPrompt}`;
      break;
    }

    case 'REFUND_COMPLETED': {
      subject = buildSubject('Refund Completed', ref);
      preheader = 'Your refund has been processed.';
      heading = 'Your refund has been processed';
      badgeLabel = 'Refunded';
      badgeTone = 'green';
      const r = ctx.refund;
      const cur = r?.currency || 'INR';
      const amt = r?.refundAmount ?? r?.amountDue ?? 0;
      const refTable = r
        ? renderKeyValueTable([
            ['Refunded Amount', formatCurrency(amt, cur)],
            ['Refund Date', r.refundDate ? formatIstDateTime(r.refundDate) : 'Processed'],
            ['Refund UTR', r.refundUtr || 'Recorded'],
            ['Status', 'Completed'],
          ])
        : '';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">Your refund has been processed successfully. Please check your bank or UPI transaction history.</p>
        ${refTable}
        ${journeyHtml}
        ${renderButton('View Refund Details', actionUrl, 'primary')}
      `;
      textSummary = `Refund completed (${ref || 'N/A'}). Amount: ${formatCurrency(amt, cur)}.`;
      break;
    }

    case 'BUS_OPEN': {
      subject = 'Bus booking is open';
      preheader = 'You asked us to tell you when bus booking starts.';
      heading = 'Bus booking is open';
      badgeLabel = 'Now open';
      badgeTone = 'green';
      textSummary = 'You asked us to tell you when bus booking starts. You can now request a bus ticket. This is the only e-mail about it.';
      bodyHtml = `
        <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">${escapeHtml(textSummary)}</p>
        ${renderButton('See bus tickets', actionUrl, 'primary')}
      `;
      break;
    }

    default: {
      bodyHtml = `${journeyHtml}${renderButton('View Booking Details', actionUrl, 'primary')}`;
      textSummary = `Booking update (${ref || 'N/A'}).`;
    }
  }

  const htmlContent = renderEmailLayout({
    preheader,
    heading,
    badgeLabel,
    badgeTone,
    customerName: ctx.customerName,
    brand: ctx.brand,
    bodyHtml,
  });

  const textContent = [
    `${ctx.brand.name} — ${ctx.brand.tagline}`,
    '',
    `Dear ${safeName},`,
    '',
    textSummary,
    '',
    `${ctx.eventType === 'BUS_OPEN' ? 'Bus tickets' : 'View Booking'}: ${actionUrl}`,
    `Support: ${ctx.brand.email} | ${ctx.brand.phone}`,
  ].join('\n');

  return { subject, htmlContent, textContent };
}
