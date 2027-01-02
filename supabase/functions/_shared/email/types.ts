export type EmailEventType =
  | 'BOOKING_REQUEST_RECEIVED'
  | 'QUOTATION_RECEIVED'
  | 'PAYMENT_RECEIPT_SUBMITTED'
  | 'PAYMENT_RECEIPT_READY'
  | 'PAYMENT_VERIFIED'
  | 'PAYMENT_REJECTED'
  | 'BOOKING_CONFIRMED'
  | 'TICKET_AVAILABLE'
  | 'TICKET_REPLACED'
  | 'BOOKING_CANCELLED'
  | 'REFUND_INITIATED'
  | 'REFUND_COMPLETED'
  | 'REFUND_CASE_UPDATE'
  | 'BUS_OPEN';

export type FlightWish = Partial<Record<'cabin' | 'baggage' | 'airline', string | null>>;
export type FlightOffer = Partial<Record<'airline' | 'flight_number' | 'departs_at' | 'arrives_at' | 'cabin' | 'stops' | 'baggage' | 'return_flight' | 'cancellation', string | null>>;

export interface AgencyBrand {
  name: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  websiteUrl: string;
  logoUrl: string;
}

export interface JourneyDetails {
  bookingReference: string;
  travelType: string;
  bookingType?: string | null;
  trainNumber?: string | null;
  trainClass?: string | null;
  boardingStation?: string | null;
  flight?: FlightWish | null;
  source: string;
  destination: string;
  journeyDate: string;
  passengerCount: number;
  statusLabel: string;
}

export interface EmailContext {
  refundCase?: { id: string; status: string; admin: boolean; amount?: number; currency?: string; reason?: string; paymentReference?: string } | null;
  eventType: EmailEventType | string;
  bookingId?: string | null;
  customerName?: string | null;
  brand: AgencyBrand;
  journey: JourneyDetails;
  quotation?: {
    amount: number;
    serviceCharge: number;
    discount?: number;
    totalAmount: number;
    currency: string;
    validUntil?: string | null;
    offer?: FlightOffer | null;
  } | null;
  payment?: {
    amount: number;
    currency: string;
    utrNumber?: string | null;
    submittedAt?: string | null;
    verifiedAt?: string | null;
    rejectionReason?: string | null;
  } | null;
  ticket?: {
    ticketNumber?: string | null;
    hasAttachment?: boolean;
  } | null;
  cancellation?: {
    reason?: string | null;
    cancelledAt?: string | null;
    refundEligible?: boolean;
  } | null;
  refund?: {
    amountDue: number;
    refundAmount?: number | null;
    currency: string;
    reason?: string | null;
    initiatedAt?: string | null;
    refundDate?: string | null;
    refundUtr?: string | null;
    status?: string | null;
    upiLocked?: boolean;
    hasProof?: boolean;
  } | null;
}

export interface RenderedEmail {
  subject: string;
  htmlContent: string;
  textContent: string;
}
