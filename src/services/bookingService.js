import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';
import { mapRefundRow } from './refundService';

export const CANCELLABLE_BOOKING_STATUSES = [
  'request_submitted',
  'under_review',
  'quotation_sent',
  'quotation_rejected',
  'payment_pending',
  'payment_rejected',
];

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return 'Service configuration is not ready yet. Please try again later.';
  }
  return null;
}

export async function createBookingRequest({ journey, passengers }) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  const isTrain = journey.travelType === 'Train';

  try {
    const payload = {
      p_travel_type: journey.travelType,
      p_source: journey.source.trim(),
      p_destination: journey.destination.trim(),
      p_journey_date: journey.journeyDate,
      p_return_date: journey.returnDate ? journey.returnDate : null,
      p_special_requirements: journey.specialRequirements.trim()
        ? journey.specialRequirements.trim()
        : null,
      p_passengers: passengers.map((p) => ({
        full_name: p.fullName.trim(),
        age: Number(p.age),
        gender: p.gender,
        passenger_type: p.passengerType,
        ...(isTrain && p.berthPreference
          ? { berth_preference: p.berthPreference }
          : {}),
      })),
      p_booking_type: isTrain ? journey.bookingType : null,
      p_train_number_or_name: isTrain
        ? journey.trainNumberOrName.trim()
        : null,
      p_train_class: isTrain ? journey.trainClass : null,
      p_boarding_station: isTrain ? journey.boardingStation.trim() : null,
      ...(journey.travelType === 'Flight' && journey.flight ? { p_flight: { ...journey.flight, airline: journey.flight.airline.trim() } } : {}),
    };

    const { data, error } = await supabase.rpc('create_booking', payload);
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }

    return {
      data: {
        bookingId: data?.booking_id,
        reference: data?.booking_reference,
        status: data?.status,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getCustomerDashboardData() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const [{ data: bookings, error: bookingsError }, { count: unreadCount }] =
      await Promise.all([
        supabase
          .from('bookings')
          .select(
            'id, booking_reference, travel_type, train_number_or_name, source, destination, journey_date, passenger_count, status, created_at'
          )
          .order('created_at', { ascending: false }),
        supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('is_read', false),
      ]);

    if (bookingsError) {
      return { data: null, error: toFriendlyError(bookingsError) };
    }

    const rows = bookings || [];
    const totalBookings = rows.length;
    const confirmedBookings = rows.filter((b) => b.status === 'confirmed').length;
    const pendingPayments = rows.filter(
      (b) =>
        b.status === 'payment_pending' ||
        b.status === 'payment_rejected' ||
        b.status === 'quotation_sent'
    ).length;
    const pendingBookings = rows.filter(
      (b) => b.status !== 'confirmed' && b.status !== 'cancelled'
    ).length;

    const mapBooking = b => ({
      id: b.id, reference: b.booking_reference, travelType: b.travel_type,
      trainNumberOrName: b.train_number_or_name, source: b.source, destination: b.destination,
      journeyDate: b.journey_date, passengerCount: b.passenger_count, status: b.status,
    });
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    return {
      data: {
        totalBookings,
        pendingBookings,
        confirmedBookings,
        pendingPayments,
        unreadNotifications: unreadCount || 0,
        upcoming: rows.filter(b => b.status === 'confirmed' && b.journey_date >= today)
          .sort((a, b) => a.journey_date.localeCompare(b.journey_date)).slice(0, 3).map(mapBooking),
        activeRequests: rows.filter(b => ['request_submitted', 'under_review', 'quotation_sent', 'booking_in_progress'].includes(b.status)).slice(0, 3).map(mapBooking),
        paymentRequests: rows.filter(b => ['payment_pending', 'payment_rejected', 'receipt_submitted', 'payment_verification'].includes(b.status)).slice(0, 3).map(mapBooking),
        bookedTrains: rows.filter(b => String(b.travel_type).toLowerCase() === 'train' && b.train_number_or_name && b.journey_date >= today &&
          !['cancelled', 'refunded'].includes(b.status)).slice(0, 5).map(mapBooking),
        recentBookings: rows.slice(0, 5).map((b) => ({
          id: b.id,
          reference: b.booking_reference,
          travelType: b.travel_type,
          source: b.source,
          destination: b.destination,
          journeyDate: b.journey_date,
          status: b.status,
          createdAt: b.created_at,
        })),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function listMyBookings({
  search = '',
  travelType = '',
  status = '',
  sortBy = 'created_desc',
  page = 1,
  pageSize = 10,
} = {}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], total: 0, error: notReady };

  try {
    let query = supabase
      .from('bookings')
      .select(
        'id, booking_reference, travel_type, source, destination, journey_date, passenger_count, status, created_at',
        { count: 'exact' }
      );

    if (travelType) {
      query = query.eq('travel_type', travelType);
    }
    if (status) {
      query = query.eq('status', status);
    }

    const cleanSearch = search.trim();
    if (cleanSearch) {
      const safePattern = `%${cleanSearch.replace(/[%_,]/g, '')}%`;
      query = query.or(
        `booking_reference.ilike.${safePattern},source.ilike.${safePattern},destination.ilike.${safePattern}`
      );
    }

    switch (sortBy) {
      case 'created_asc':
        query = query.order('created_at', { ascending: true });
        break;
      case 'journey_asc':
        query = query.order('journey_date', { ascending: true });
        break;
      case 'journey_desc':
        query = query.order('journey_date', { ascending: false });
        break;
      default:
        query = query.order('created_at', { ascending: false });
        break;
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data, count, error } = await query;
    if (error) {
      return { data: [], total: 0, error: toFriendlyError(error) };
    }

    return {
      data: (data || []).map((row) => ({
        id: row.id,
        reference: row.booking_reference,
        travelType: row.travel_type,
        source: row.source,
        destination: row.destination,
        journeyDate: row.journey_date,
        passengerCount: row.passenger_count,
        status: row.status,
        createdAt: row.created_at,
      })),
      total: count || 0,
      error: null,
    };
  } catch (err) {
    return { data: [], total: 0, error: toFriendlyError(err) };
  }
}

export async function getMyBookingDetails(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select(
        'id, booking_reference, travel_type, booking_type, train_number_or_name, train_class, boarding_station, flight, source, destination, journey_date, return_date, passenger_count, special_requirements, status, created_at, updated_at'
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
      { data: refund },
      { data: gatewayOrder },
    ] = await Promise.all([
      supabase
        .from('passengers')
        .select('id, full_name, age, gender, passenger_type, berth_preference')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }),
      supabase
        .from('quotations')
        .select(
          'id, amount, service_charge, discount, total_amount, currency, notes, offer, status, valid_until, accepted_at, collector_account_name, collector_upi_id, collector_qr_path, created_at'
        )
        .eq('booking_id', bookingId)
        .neq('status', 'draft')
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select(
          'id, quotation_id, amount, currency, utr_number, gateway_provider, status, rejection_reason, verified_at, created_at, gateway_method, gateway_paid_at, gateway_refund_state, gateway_refund_last_state, gateway_refunded_paise, payment_receipts(id,receipt_number,generation_state,generated_at)'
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
      supabase.rpc('legacy_refund_summary', { p_booking: bookingId }),
      supabase.from('razorpay_orders').select('booking_id, state').eq('booking_id', bookingId).maybeSingle(),
    ]);

    const latestQuotation = quotations?.[0] || null;
    const latestPayment = payments?.[0] || null;
    const latestTicket = tickets?.[0] || null;



    return {
      data: {
        id: booking.id,
        reference: booking.booking_reference,
        travelType: booking.travel_type,
        bookingType: booking.booking_type,
        trainNumberOrName: booking.train_number_or_name,
        trainClass: booking.train_class,
        boardingStation: booking.boarding_station,
        flight: booking.flight || null,
        source: booking.source,
        destination: booking.destination,
        journeyDate: booking.journey_date,
        returnDate: booking.return_date,
        passengerCount: booking.passenger_count,
        specialRequirements: booking.special_requirements,
        status: booking.status,
        gatewayOrderState: gatewayOrder?.state || null,
        createdAt: booking.created_at,
        passengers: (passengers || []).map((p) => ({
          id: p.id,
          fullName: p.full_name,
          age: p.age,
          gender: p.gender,
          passengerType: p.passenger_type,
          berthPreference: p.berth_preference,
        })),
        quotation: latestQuotation
          ? {
              id: latestQuotation.id,
              amount: latestQuotation.amount,
              serviceCharge: latestQuotation.service_charge,
              discount: latestQuotation.discount,
              totalAmount: latestQuotation.total_amount,
              currency: latestQuotation.currency,
              notes: latestQuotation.notes,
              offer: latestQuotation.offer || null,
              status: latestQuotation.status,
              validUntil: latestQuotation.valid_until,
              acceptedAt: latestQuotation.accepted_at,
              collectorAccountName: latestQuotation.collector_account_name,
              collectorUpiId: latestQuotation.collector_upi_id,

            }
          : null,
        payment: latestPayment
          ? {
              id: latestPayment.id,
              quotationId: latestPayment.quotation_id,
              amount: latestPayment.amount,
              currency: latestPayment.currency,
              utrNumber: latestPayment.utr_number,
              gatewayProvider: latestPayment.gateway_provider,
              status: latestPayment.status,
              rejectionReason: latestPayment.rejection_reason,
              verifiedAt: latestPayment.verified_at,
              createdAt: latestPayment.created_at,
              method: latestPayment.gateway_method,
              paidAt: latestPayment.gateway_paid_at,
              refundState: latestPayment.gateway_refund_state,
              refundLastState: latestPayment.gateway_refund_last_state,
              refundedPaise: latestPayment.gateway_refunded_paise,
              receipt: latestPayment.payment_receipts?.find(r => r.receipt_number) || null,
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
        refund: mapRefundRow(refund),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function cancelBooking(bookingId, remarks = '') {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('cancel_booking', {
      p_booking_id: bookingId,
      p_remarks: remarks ? remarks.trim() : null,
    });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}
