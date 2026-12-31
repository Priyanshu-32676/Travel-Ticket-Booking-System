import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { BRAND } from '../../config/brand';

// Also told to search engines (src/prerender.jsx).
const RIDES = [
  { q: 'How does a shared ride work?', a: 'Members who are making a journey anyway offer their empty seats. You search your route, book a seat and meet at the pickup point. The ride starts when you say your start code. Join once with an identity document that our team checks.' },
  { q: 'What does a shared ride cost?', a: 'A ride can be free. A driver may also ask for a share of the fuel cost, worked out from the distance. You see the highest total before you book. The driver pays a part too, so nobody drives for profit. It is not a taxi service.' },
  { q: 'Can I share the way to college or office every day?', a: 'Yes. A driver can offer a ride once and repeat it on other days. You can save your route and look for rides at your usual time. Whether a ride exists depends on the members on your way.' },
];
export const FAQS = [
  ...(isRideMateEnabled() ? RIDES : []),
  { q: 'How do I request a ticket?', a: 'Choose Train or Flight at the top of this page, enter your route, date, and passenger count, and submit your request through the booking form.' },
  { q: 'When do I need to pay?', a: 'You only pay after our team reviews your request and sends you a quotation with the fare and service charges.' },
  { q: 'How do I receive my quotation?', a: 'Your quotation appears in your customer dashboard and is also sent to your registered email address.' },
  { q: 'What happens if my ticket cannot be booked?', a: 'If your ticket cannot be confirmed, our team initiates a full refund of your verified payment.' },
  { q: 'How do I download my confirmed ticket?', a: 'Once issued, your digital ticket is available in My Trips and attached to your confirmation email.' },
  { q: 'How can I track my refund?', a: 'You can view real-time refund status, UTR details, and proof directly on your booking details page.' },
  { q: 'How long does refund processing take?', a: 'We target refund initiation within 1 hour of approval; actual bank credit time depends on your bank or payment provider.' },
  { q: 'How can I contact customer support?', a: 'Visit the Contact page or use the agency email and phone number listed in the footer.' },
  { q: `What is ${BRAND} RideMate?`, a: isRideMateEnabled() ? `The part of ${BRAND} for shared rides on bikes, scooties and in cars.` : `${BRAND} RideMate is our upcoming community ride-sharing service for two-wheelers and four-wheelers, currently under development.` },
];
