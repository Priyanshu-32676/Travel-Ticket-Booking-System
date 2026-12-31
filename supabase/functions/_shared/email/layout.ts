import { escapeHtml, sanitizeAppUrl } from './formatters.ts';
import { renderBadge } from './components.ts';
import { AgencyBrand } from './types.ts';

export interface LayoutOptions {
  preheader: string;
  heading: string;
  badgeLabel: string;
  badgeTone: 'blue' | 'amber' | 'green' | 'red';
  customerName?: string | null;
  brand: AgencyBrand;
  bodyHtml: string;
  footerNote?: string;
  footerLink?: { label: string; url: string };
}

export function renderEmailLayout(opts: LayoutOptions): string {
  const year = new Date().getUTCFullYear();
  const safeName = opts.customerName?.trim() ? opts.customerName.trim() : 'Customer';
  const website = sanitizeAppUrl(opts.brand.websiteUrl);
  const privacyUrl = sanitizeAppUrl(opts.brand.websiteUrl, '/privacy');
  const termsUrl = sanitizeAppUrl(opts.brand.websiteUrl, '/terms');
  const refundUrl = sanitizeAppUrl(opts.brand.websiteUrl, '/refund-policy');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F1F5F9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2E8F0;">
          <!-- Header -->
          <tr>
            <td style="background-color:#0B1739;padding:20px 24px;border-bottom:4px solid #FF9A5C;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="vertical-align:middle;width:56px;">
                    <img src="${escapeHtml(opts.brand.logoUrl)}" alt="${escapeHtml(opts.brand.name)}" width="48" height="48" style="display:block;border-radius:8px;background-color:#FFFFFF;padding:2px;" />
                  </td>
                  <td style="vertical-align:middle;padding-left:12px;">
                    <div style="font-size:20px;font-weight:800;color:#FFFFFF;line-height:1.2;">${escapeHtml(opts.brand.name)}</div>
                    <div style="font-size:12px;color:#CBD5E1;margin-top:2px;">${escapeHtml(opts.brand.tagline)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Status & Greeting -->
          <tr>
            <td style="padding:24px 24px 8px 24px;">
              <div style="margin-bottom:12px;">${renderBadge(opts.badgeLabel, opts.badgeTone)}</div>
              <h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.3;color:#0F172A;">${escapeHtml(opts.heading)}</h1>
              <p style="margin:0 0 14px 0;font-size:16px;line-height:1.6;color:#0F172A;">Dear ${escapeHtml(safeName)},</p>
              ${opts.bodyHtml}
            </td>
          </tr>
          <!-- Support Section -->
          <tr>
            <td style="padding:16px 24px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;">
              <div style="font-size:14px;font-weight:700;color:#0F172A;margin-bottom:4px;">Need assistance? We're here to help.</div>
              <div style="font-size:13px;color:#64748B;line-height:1.6;">
                Email: <a href="mailto:${escapeHtml(opts.brand.email)}" style="color:#1E40AF;text-decoration:none;">${escapeHtml(opts.brand.email)}</a> &bull;
                Phone: <a href="tel:${escapeHtml(opts.brand.phone.replace(/\s+/g, ''))}" style="color:#1E40AF;text-decoration:none;">${escapeHtml(opts.brand.phone)}</a><br />
                ${escapeHtml(opts.brand.address)} &bull; <a href="${escapeHtml(website)}" style="color:#1E40AF;text-decoration:none;">${escapeHtml(website)}</a>
              </div>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:16px 24px;background-color:#F1F5F9;text-align:center;font-size:12px;color:#64748B;line-height:1.6;">
              <div>&copy; ${year} ${escapeHtml(opts.brand.name)}. All rights reserved.</div>
              <div style="margin-top:4px;">
                <a href="${escapeHtml(privacyUrl)}" style="color:#64748B;text-decoration:underline;">Privacy Policy</a> &bull;
                <a href="${escapeHtml(termsUrl)}" style="color:#64748B;text-decoration:underline;">Terms &amp; Conditions</a> &bull;
                <a href="${escapeHtml(refundUrl)}" style="color:#64748B;text-decoration:underline;">Refund &amp; Cancellation Policy</a>
              </div>
              <div style="margin-top:6px;">${opts.footerNote ? escapeHtml(opts.footerNote) : `This is an automated transactional email regarding your booking with ${escapeHtml(opts.brand.name)}.`}${opts.footerLink ? ` <a href="${escapeHtml(opts.footerLink.url)}" style="color:#64748B;text-decoration:underline;">${escapeHtml(opts.footerLink.label)}</a>` : ''}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
