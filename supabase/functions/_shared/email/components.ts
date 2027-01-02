import { escapeHtml, formatStatusLabel } from './formatters.ts';
import { wishRows } from './flight.ts';
import { JourneyDetails } from './types.ts';

export function renderBadge(label: string, tone: 'blue' | 'amber' | 'green' | 'red' = 'blue'): string {
  const palette = {
    blue: { bg: '#DBEAFE', fg: '#1E40AF', border: '#BFDBFE' },
    amber: { bg: '#FEF3C7', fg: '#B45309', border: '#FDE68A' },
    green: { bg: '#DCFCE7', fg: '#15803D', border: '#BBF7D0' },
    red: { bg: '#FEE2E2', fg: '#DC2626', border: '#FECACA' },
  }[tone];
  return `<span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;background-color:${palette.bg};color:${palette.fg};border:1px solid ${palette.border};">${escapeHtml(label)}</span>`;
}

export function renderButton(label: string, url: string, tone: 'primary' | 'accent' = 'primary'): string {
  const bg = tone === 'accent' ? '#F97316' : '#1E40AF';
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 12px 0;">
    <tr>
      <td align="center" bgcolor="${bg}" style="border-radius:8px;">
        <a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:14px 28px;min-height:44px;line-height:1.2;font-family:Arial,sans-serif;font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:8px;box-sizing:border-box;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>
  <p style="margin:0 0 16px 0;font-size:12px;color:#64748B;word-break:break-all;overflow-wrap:anywhere;">If the button doesn't work, copy this link: <a href="${escapeHtml(url)}" style="color:#1E40AF;">${escapeHtml(url)}</a></p>`;
}

export function renderAlertBox(text: string, tone: 'info' | 'warning' | 'danger' | 'success' = 'info'): string {
  const styles = {
    info: { bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E3A8A' },
    warning: { bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E' },
    danger: { bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B' },
    success: { bg: '#F0FDF4', border: '#BBF7D0', fg: '#166534' },
  }[tone];
  return `<div style="margin:16px 0;padding:14px 16px;border-radius:8px;background-color:${styles.bg};border:1px solid ${styles.border};color:${styles.fg};font-size:14px;line-height:1.5;">${escapeHtml(text)}</div>`;
}

export function renderKeyValueTable(rows: Array<[string, string]>): string {
  const trs = rows
    .filter(([, v]) => v !== '' && v !== undefined && v !== null)
    .map(
      ([k, v]) => `<tr>
        <td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-size:14px;color:#64748B;width:42%;vertical-align:top;">${escapeHtml(k)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;font-weight:600;vertical-align:top;">${escapeHtml(v)}</td>
      </tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;border:1px solid #E2E8F0;border-radius:8px;border-collapse:separate;background-color:#F8FAFC;">${trs}</table>`;
}

export function renderJourneyCard(j: JourneyDetails): string {
  const rows: Array<[string, string]> = [];
  if (j.bookingReference) rows.push(['Booking Reference', j.bookingReference]);
  rows.push(['Travel Type', j.travelType]);
  if (j.bookingType) rows.push(['Booking Type', j.bookingType]);
  if (j.trainNumber) rows.push(['Train', j.trainNumber]);
  rows.push(['From', j.source]);
  rows.push(['To', j.destination]);
  if (j.boardingStation) rows.push(['Boarding Station', j.boardingStation]);
  rows.push(['Journey Date', j.journeyDate]);
  if (j.trainClass) rows.push(['Travel Class', j.trainClass]);
  rows.push(...wishRows(j.flight));
  rows.push(['Passengers', String(j.passengerCount)]);
  rows.push(['Status', formatStatusLabel(j.statusLabel)]);
  return renderKeyValueTable(rows);
}
