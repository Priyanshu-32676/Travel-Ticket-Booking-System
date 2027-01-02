import { formatClock, formatDate } from './rideFormat';
import { formatRegistrationNumber } from './rideOffer';

// Opens WhatsApp with a ready text. The member picks the person and sends it: the website sends nothing.
export function whatsAppLink(text, phone) {
  const number = String(phone ?? '').replace(/\D/g, '').slice(-10);
  return `https://wa.me/${/^[6-9]\d{9}$/.test(number) ? `91${number}` : ''}?text=${encodeURIComponent(text)}`;
}
export function tripText(booking, link) {
  const driver = booking.role === 'driver';
  return [`My RideMate trip ${booking.booking_reference}`, `${formatDate(booking.departure_at)}, ${formatClock(booking.departure_at)}: ${booking.pickup_name} to ${booking.drop_name}`,
    `${driver ? 'My vehicle' : `Driver ${booking.other?.name ?? ''}`}: ${booking.vehicle}, ${formatRegistrationNumber(booking.registration)}`, link ? `Follow the trip: ${link}` : ''].filter(Boolean).join('\n');
}
