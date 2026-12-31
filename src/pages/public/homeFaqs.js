import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { BRAND } from '../../config/brand';

// Also told to search engines (src/prerender.jsx).
export const FAQS = [
  { q: 'How do I request a ticket?', a: 'Select your travel mode above, enter your route, date, and passenger count, and submit your request through the booking form.' },
  { q: 'When do I need to pay?', a: 'You only pay after our team reviews your request and sends you a quotation with the fare and service charges.' },
  { q: 'How do I receive my quotation?', a: 'Your quotation appears in your customer dashboard and is also sent to your registered email address.' },
  { q: 'What happens if my ticket cannot be booked?', a: 'If your ticket cannot be confirmed, our team initiates a full refund of your verified payment.' },
  { q: 'How do I download my confirmed ticket?', a: 'Once issued, your digital ticket is available in My Trips and attached to your confirmation email.' },
  { q: 'How can I track my refund?', a: 'You can view real-time refund status, UTR details, and proof directly on your booking details page.' },
  { q: 'How long does refund processing take?', a: 'We target refund initiation within 1 hour of approval; actual bank credit time depends on your bank or payment provider.' },
  { q: 'How can I contact customer support?', a: 'Visit the Contact page or use the agency email and phone number listed in the footer.' },
  { q: `What is ${BRAND} RideMate?`, a: isRideMateEnabled() ? 'Explore community ride sharing for two-wheelers and four-wheelers in the RideMate preview.' : `${BRAND} RideMate is our upcoming community ride-sharing service for two-wheelers and four-wheelers, currently under development.` },
];
