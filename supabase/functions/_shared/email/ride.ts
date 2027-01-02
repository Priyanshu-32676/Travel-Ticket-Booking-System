// RideMate e-mails, in the same layout as the ticket e-mails. They carry references, times and amounts.
// Never: reasons for refused documents, places, phone numbers, chat text or the text of a complaint.
import { renderAlertBox, renderButton, renderKeyValueTable } from './components.ts';
import { escapeHtml, formatCurrency, maskUtr, sanitizeAppUrl } from './formatters.ts';
import { renderEmailLayout } from './layout.ts';
import type { AgencyBrand, RenderedEmail } from './types.ts';
import { BRAND } from '../brand.ts';

export interface RideFacts {
  booking?: string; ride?: string; seats?: number; driver?: boolean; departure?: string; test?: boolean; direct?: boolean; share_paise?: number; fees_paise?: number; tax_paise?: number; total_paise?: number;
  payment_id?: string | null; paid_paise?: number | null; refunded_paise?: number | null; payout_paise?: number | null;
}
export interface RideMail { event: string; title: string; body: string; link?: string | null; name?: string | null; facts?: RideFacts | null; brand: AgencyBrand }
type Tone = 'blue' | 'amber' | 'green' | 'red';
type Row = [string, string];

const money = (paise?: number | null) => (paise ? formatCurrency(paise / 100, 'INR') : '');
const trip = (f: RideFacts): Row[] => [['Booking', f.booking ?? ''], ['Ride', f.ride ?? ''], ['Leaves', f.departure ?? ''], ['Seats', f.seats ? String(f.seats) : '']];
// direct: the passenger pays only our fees through the website, and the share straight to the driver after the ride.
const fees = (f: RideFacts) => (f.fees_paise ?? 0) + (f.tax_paise ?? 0);
const bill = (f: RideFacts): Row[] => [['Fuel share', f.direct ? '' : money(f.share_paise)], [`${BRAND} fees`, money(f.fees_paise)], ['Tax on the fees', money(f.tax_paise)], ['Total', money(f.direct ? fees(f) : f.total_paise)]];
const toDriver = (f: RideFacts): Row => [f.driver ? 'Your share, by UPI after the ride' : 'To your driver by UPI, after the ride', money(f.share_paise)];
const SAFE = 'We never ask for your UPI PIN or an OTP.';

// title and text replace those of the notice where the notice names a document or gives a private reason.
type Kind = { title?: string; badge: string; tone: Tone; button: string; text?: string; rows?: (f: RideFacts) => Row[]; note?: string };
const KINDS: Record<string, Kind> = {
  MEMBERSHIP_SUBMITTED: { badge: 'Welcome', tone: 'blue', button: 'Send your documents', text: `Welcome to RideMate, the ride-sharing community of ${BRAND}. Your details are saved. Next, upload your photo and an identity proof on the website. A person checks them before you can book or offer a ride.`, note: 'Upload documents only on the website. Never send them by e-mail.' },
  REVIEW_APPROVED: { badge: 'Approved', tone: 'green', button: 'Open RideMate' },
  REVIEW_NEEDS_ACTION: { title: 'Your verification needs attention', badge: 'Action needed', tone: 'amber', button: 'See what is needed', text: 'Something in your verification needs your attention. For your privacy we do not write the details in an e-mail. Sign in to read them.', note: 'Upload documents only on the website. Never send them by e-mail.' },
  DOCUMENT_EXPIRING: { title: 'A document ends soon', badge: 'Ends soon', tone: 'amber', button: 'Send the new document', text: 'One of the documents in your RideMate account ends soon. Sign in to see which one, and send the new one before then.' },
  VERIFICATION_WAITING: { badge: 'Not finished', tone: 'blue', button: 'Finish verification' },
  COMMUNITY_APPROVED: { badge: 'Approved', tone: 'green', button: 'Open RideMate' },
  COMMUNITY_REJECTED: { badge: 'Not approved', tone: 'amber', button: 'Read the reason', text: 'Your request to join a community was not approved. Sign in to read the reason.' },
  COMMUNITY_REVOKED: { badge: 'Ended', tone: 'amber', button: 'Read the reason', text: 'Your membership of a community has ended. Sign in to read the reason.' },
  ACCOUNT_DECISION: { badge: 'Your account', tone: 'red', button: 'Read the decision' },
  REPORT_UPDATE: { badge: 'Complaint', tone: 'blue', button: 'Read more' },
  FRAUD_CLAIM: { badge: 'Decision', tone: 'blue', button: 'Read the decision' },
  RIDE_REQUEST: { badge: 'New request', tone: 'blue', button: 'Answer the request', rows: trip },
  INVITE_ACCEPTED: { badge: 'Confirmed', tone: 'green', button: 'Open the booking', rows: trip },
  BOOKING_CONFIRMED: { badge: 'Confirmed', tone: 'green', button: 'Open the booking', rows: (f) => [...trip(f), ['At most to pay', f.driver ? '' : money(f.total_paise)]] },
  BOOKING_REJECTED: { badge: 'Declined', tone: 'amber', button: 'Open the booking', rows: trip },
  BOOKING_EXPIRED: { badge: 'Closed', tone: 'amber', button: 'Open the booking', rows: trip },
  BOOKING_CANCELLED: { badge: 'Cancelled', tone: 'red', button: 'Open the booking', rows: trip },
  RIDE_CANCELLED: { badge: 'Cancelled', tone: 'red', button: 'Open the booking', rows: trip, text: 'A ride has been cancelled. You can look for another one on the website.' },
  RIDE_RESCHEDULED: { badge: 'New time', tone: 'amber', button: 'Open the booking', rows: trip },
  RIDE_NEEDS_PAPERS: { badge: 'Action needed', tone: 'red', button: 'Check your papers' },
  BOOKING_COMPLETED: { badge: 'Completed', tone: 'green', button: 'Rate your ride', rows: trip },
  BOOKING_AUTO_CLOSED: { badge: 'Completed', tone: 'blue', button: 'Open the booking', rows: trip },
  BOOKING_NO_SHOW: { badge: 'No-show', tone: 'red', button: 'Open the booking', rows: trip, text: 'The driver has marked that you did not come. If this is not right, question the booking on its page within 14 days. A person looks at it.' },
  DRIVER_ABSENT: { badge: 'Please check', tone: 'red', button: 'Open the booking', rows: trip },
  BOOKING_DISPUTED: { badge: 'Being checked', tone: 'amber', button: 'Open the booking', rows: trip },
  BOOKING_DISPUTE_CLOSED: { badge: 'Checked', tone: 'blue', button: 'Read the result', rows: trip },
  RIDE_TOMORROW: { badge: 'Coming up', tone: 'blue', button: 'Open your ride', rows: trip },
  RESPONSE_WAITING: { badge: 'Please answer', tone: 'amber', button: 'Answer the request', rows: trip },
  PAYMENT_DUE: { badge: 'Payment due', tone: 'amber', button: 'Pay now', rows: (f) => [...trip(f), ...bill(f)], note: `Pay only on the ${BRAND} website. We never ask for your UPI PIN or an OTP.` },
  PAYMENT_FAILED: { badge: 'Not paid', tone: 'red', button: 'Try again', rows: (f) => [['Booking', f.booking ?? ''], ['Total', money(f.direct ? fees(f) : f.total_paise)]], note: `Pay only on the ${BRAND} website. We never ask for your UPI PIN or an OTP.` },
  RIDE_PAID: { badge: 'Paid', tone: 'green', button: 'Open your receipt', rows: (f) => [...trip(f), ...bill(f), ['Paid', money(f.paid_paise)], ['Payment ID', f.payment_id ?? '']], note: 'This is a receipt for a shared ride, not a tax invoice.' },
  SHARE_SENT: { badge: 'Please answer', tone: 'amber', button: 'Answer on the booking page', rows: (f) => [...trip(f), ['Your share', money(f.share_paise)]], note: `Look in your bank or UPI app first. No bank has confirmed this payment to ${BRAND}.` },
  SHARE_RECEIVED: { badge: 'Settled', tone: 'green', button: 'Open the booking', rows: (f) => [...trip(f), ['Paid to your driver', money(f.share_paise)]], note: 'Your driver confirmed this. It is not a bank receipt.' },
  SHARE_NOT_RECEIVED: { badge: 'Please check', tone: 'red', button: 'Open the booking', rows: (f) => [...trip(f), ['To your driver', money(f.share_paise)]], note: `Pay only to the UPI ID on your booking page. ${SAFE}` },
  PAYOUT_SENT: { badge: 'Sent to you', tone: 'green', button: 'See your payments', rows: (f) => [['Booking', f.booking ?? ''], ['Ride', f.ride ?? ''], ['Amount', money(f.payout_paise)]], note: 'This is your share of the fuel cost coming back, not income.' },
  REFUND_DUE: { badge: 'Refund started', tone: 'blue', button: 'Open the booking', rows: (f) => [['Booking', f.booking ?? ''], ['Paid', money(f.paid_paise)]] },
  RIDE_REFUNDED: { badge: 'Refund sent', tone: 'green', button: 'Open the booking', rows: (f) => [['Booking', f.booking ?? ''], ['Refunded', money(f.refunded_paise)]], note: 'Your bank may need some working days to show the money.' },
  UNREAD_REMINDER: { badge: 'Unread', tone: 'blue', button: 'Read them' },
  SYSTEM_ALERT: { badge: 'Action needed', tone: 'red', button: 'See what to do' },
  DELIVERY_TEST: { badge: 'Test', tone: 'blue', button: 'Open RideMate Admin' },
};
// The same notices when the share goes straight to the driver.
const DIRECT: Record<string, Partial<Kind>> = {
  PAYMENT_DUE: { button: 'Pay your driver', rows: (f) => [...trip(f), ['To your driver by UPI', money(f.share_paise)]], note: `Pay only to the UPI ID on your booking page. ${SAFE}` },
  RIDE_PAID: { rows: (f) => (f.driver ? [...trip(f), toDriver(f)] : [...trip(f), ...bill(f), ['Paid', money(f.paid_paise)], ['Payment ID', f.payment_id ?? ''], toDriver(f)]) },
};
const MONEY = /^(PAYMENT|RIDE_PAID|PAYOUT|SHARE_|REFUND|RIDE_REFUNDED)/;

export const hasRideEmail = (event: string) => event in KINDS;
export function renderRideEmail(mail: RideMail): RenderedEmail {
  const facts = mail.facts ?? {}, kind: Kind = { ...KINDS[mail.event], ...(facts.direct ? DIRECT[mail.event] : {}) };
  const title = kind.title ?? mail.title;
  const text = (kind.text ?? mail.body).replace(/UTR ([A-Z0-9]+)/, (_, utr) => `UTR ${maskUtr(utr)}`);
  const url = sanitizeAppUrl(mail.brand.websiteUrl, mail.link || '/customer/ridemate/notifications');
  const settings = sanitizeAppUrl(mail.brand.websiteUrl, '/customer/ridemate/notifications?settings=1');
  const rows = (kind.rows?.(facts) ?? []).filter(([, v]) => v);
  const test = facts.test && MONEY.test(mail.event) ? 'This is a test in the Sandbox. No real money moves.' : '';
  const subject = `${title}${facts.booking && !title.includes(facts.booking) ? ` | ${facts.booking}` : ''}`;
  const htmlContent = renderEmailLayout({
    preheader: text.slice(0, 140), heading: title, badgeLabel: kind.badge, badgeTone: kind.tone, customerName: mail.name || 'RideMate member',
    brand: { ...mail.brand, name: `${mail.brand.name.replace(/ Travels$/, '')} RideMate`, tagline: 'Share the journey. Share the cost.' },
    footerNote: `You get this e-mail because you are a member of ${BRAND} RideMate.`, footerLink: { label: 'Choose which e-mails you get', url: settings },
    bodyHtml: `<p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;">${escapeHtml(text)}</p>${test ? renderAlertBox(test, 'warning') : ''}${rows.length ? renderKeyValueTable(rows) : ''}${kind.note ? renderAlertBox(kind.note, 'info') : ''}${renderButton(kind.button, url, 'accent')}`,
  });
  const textContent = [`Dear ${mail.name || 'RideMate member'},`, '', text, ...(test ? ['', test] : []), ...(rows.length ? ['', ...rows.map(([k, v]) => `${k}: ${v}`)] : []), ...(kind.note ? ['', kind.note] : []), '', `${kind.button}: ${url}`, `Choose which e-mails you get: ${settings}`].join('\n');
  return { subject, htmlContent, textContent };
}
