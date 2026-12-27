import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

// createBookingRequest and listMyBookings belong to Phase 3 / Phase 6.

export async function createBookingRequest() {
  return {
    data: null,
    error: 'Booking requests cannot be submitted right now. Please try again later.',
  };
}

export async function listMyBookings() {
  return {
    data: [],
    total: 0,
    error: null,
  };
}

export async function getMyBookingDetails(bookingId) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: null,
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

  try {
    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select(
        'id, booking_reference, travel_type, source, destination, journey_date, return_date, passenger_count, special_requirements, status, created_at, updated_at'
      )
      .eq('id', bookingId)
      .maybeSingle();

    if (bookingError) {
      return { data: null, error: toFriendlyError(bookingError) };
    }
    if (!booking) {
      return { data: null, error: 'The requested booking could not be found.' };
    }

    const [
      { data: passengers },
      { data: quotations },
      { data: payments },
      { data: tickets },
      { data: history },
    ] = await Promise.all([
      supabase
        .from('passengers')
        .select('id, full_name, age, gender, passenger_type')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }),
      supabase
        .from('quotations')
        .select(
          'id, amount, service_charge, total_amount, currency, notes, status, valid_until, accepted_at, created_at'
        )
        .eq('booking_id', bookingId)
        .neq('status', 'draft')
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select(
          'id, quotation_id, amount, currency, utr_number, status, rejection_reason, verified_at, created_at'
        )
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false }),
      supabase
        .from('tickets')
        .select('id, ticket_number, file_path, file_name, uploaded_at')
        .eq('booking_id', bookingId)
        .order('uploaded_at', { ascending: false }),
      supabase
        .from('booking_status_history')
        .select('id, old_status, new_status, remarks, created_at')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }),
    ]);

    const latestQuotation = quotations?.[0] || null;
    const latestPayment = payments?.[0] || null;
    const latestTicket = tickets?.[0] || null;

    return {
      data: {
        id: booking.id,
        reference: booking.booking_reference,
        travelType: booking.travel_type,
        source: booking.source,
        destination: booking.destination,
        journeyDate: booking.journey_date,
        returnDate: booking.return_date,
        passengerCount: booking.passenger_count,
        specialRequirements: booking.special_requirements,
        status: booking.status,
        createdAt: booking.created_at,
        passengers: (passengers || []).map((p) => ({
          id: p.id,
          fullName: p.full_name,
          age: p.age,
          gender: p.gender,
          passengerType: p.passenger_type,
        })),
        quotation: latestQuotation
          ? {
              id: latestQuotation.id,
              amount: latestQuotation.amount,
              serviceCharge: latestQuotation.service_charge,
              totalAmount: latestQuotation.total_amount,
              currency: latestQuotation.currency,
              notes: latestQuotation.notes,
              status: latestQuotation.status,
              validUntil: latestQuotation.valid_until,
              acceptedAt: latestQuotation.accepted_at,
            }
          : null,
        payment: latestPayment
          ? {
              id: latestPayment.id,
              quotationId: latestPayment.quotation_id,
              amount: latestPayment.amount,
              currency: latestPayment.currency,
              utrNumber: latestPayment.utr_number,
              status: latestPayment.status,
              rejectionReason: latestPayment.rejection_reason,
              verifiedAt: latestPayment.verified_at,
              createdAt: latestPayment.created_at,
            }
          : null,
        ticket: latestTicket
          ? {
              id: latestTicket.id,
              ticketNumber: latestTicket.ticket_number,
              filePath: latestTicket.file_path,
              fileName: latestTicket.file_name,
              uploadedAt: latestTicket.uploaded_at,
            }
          : null,
        history: (history || []).map((h) => ({
          id: h.id,
          oldStatus: h.old_status,
          newStatus: h.new_status,
          remarks: h.remarks,
          createdAt: h.created_at,
        })),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}
