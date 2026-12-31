import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';
import { mapRefundRow } from './refundService';
import { getSignedDownloadUrl } from './paymentService';

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return 'Service configuration is not ready yet. Please try again later.';
  }
  return null;
}

export async function getAdminActionCounts() {
  const notReady = assertSupabaseReady();
  if (notReady) {
    return {
      data: { newRequests: 0, paymentsToVerify: 0, ticketsNeeded: 0 },
      error: null,
    };
  }

  try {
    const [
      { data: bookings, error: bErr },
      { data: payments, error: pErr },
      { data: tickets, error: tErr },
    ] = await Promise.all([
      supabase.from('bookings').select('id, status'),
      supabase.from('payments').select('id, status'),
      supabase.from('tickets').select('booking_id'),
    ]);

    if (bErr || pErr || tErr) {
      return {
        data: { newRequests: 0, paymentsToVerify: 0, ticketsNeeded: 0 },
        error: null,
      };
    }

    const ticketBookingIds = new Set((tickets || []).map((t) => t.booking_id));
    const bRows = bookings || [];
    const pRows = payments || [];

    return {
      data: {
        newRequests: bRows.filter((b) => b.status === 'request_submitted').length,
        paymentsToVerify: pRows.filter(
          (p) => p.status === 'submitted' || p.status === 'under_verification'
        ).length,
        ticketsNeeded: bRows.filter(
          (b) =>
            (b.status === 'confirmed' || b.status === 'booking_in_progress') &&
            !ticketBookingIds.has(b.id)
        ).length,
      },
      error: null,
    };
  } catch {
    return {
      data: { newRequests: 0, paymentsToVerify: 0, ticketsNeeded: 0 },
      error: null,
    };
  }
}

export async function getAdminDashboardStats() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const [
      { data: bookings, error: bErr },
      { data: payments, error: pErr },
      { data: tickets, error: tErr },
      { count: underReview, error: reviewErr },
      { count: rejectedPayments, error: rejectedErr },
    ] = await Promise.all([
      supabase.from('bookings').select('id, status'),
      supabase.from('payments').select('id, status'),
      supabase.from('tickets').select('booking_id'),
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'under_review'),
      supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'rejected'),
    ]);

    if (bErr) return { data: null, error: toFriendlyError(bErr) };
    if (pErr) return { data: null, error: toFriendlyError(pErr) };
    if (tErr) return { data: null, error: toFriendlyError(tErr) };
    if (reviewErr || rejectedErr) return { data: null, error: toFriendlyError(reviewErr || rejectedErr) };

    const bRows = bookings || [];
    const pRows = payments || [];
    const ticketBookingIds = new Set((tickets || []).map((t) => t.booking_id));

    return {
      data: {
        totalBookings: bRows.length,
        underReview: underReview || 0,
        rejectedPayments: rejectedPayments || 0,
        newRequests: bRows.filter((b) => b.status === 'request_submitted').length,
        pendingRequests: bRows.filter(
          (b) => b.status === 'request_submitted' || b.status === 'under_review'
        ).length,
        quotationsSent: bRows.filter((b) => b.status === 'quotation_sent').length,
        paymentsToVerify: pRows.filter(
          (p) => p.status === 'submitted' || p.status === 'under_verification'
        ).length,
        confirmedBookings: bRows.filter((b) => b.status === 'confirmed').length,
        ticketsNeeded: bRows.filter(
          (b) =>
            (b.status === 'confirmed' || b.status === 'booking_in_progress') &&
            !ticketBookingIds.has(b.id)
        ).length,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function listAdminBookings({
  search = '',
  travelType = '',
  status = '',
  sort = 'journey_asc',
} = {}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    let query = supabase
      .from('bookings')
      .select(
        'id, booking_reference, customer_id, travel_type, booking_type, train_class, source, destination, journey_date, return_date, flight, passenger_count, status, assigned_admin_id, created_at'
      );

    if (travelType) query = query.eq('travel_type', travelType);
    if (status) query = query.eq('status', status);

    const cleanSearch = search.trim();
    if (cleanSearch) {
      // Fetch matching references/routes or filter client-side with customer name/phone
    }

    if (sort === 'created_desc') {
      query = query.order('created_at', { ascending: false });
    } else {
      query = query.order('journey_date', { ascending: true });
    }

    const { data, error } = await query;
    if (error) return { data: [], error: toFriendlyError(error) };

    const rows = data || [];
    const customerIds = [...new Set(rows.map((r) => r.customer_id).filter(Boolean))];
    let profileMap = {};
    if (customerIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', customerIds);
      profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    }

    let mapped = rows.map((r) => ({
      id: r.id,
      reference: r.booking_reference,
      customerId: r.customer_id,
      customerName: profileMap[r.customer_id]?.full_name || '',
      customerPhone: profileMap[r.customer_id]?.phone || '',
      travelType: r.travel_type,
        returnDate: r.return_date,
        flight: r.flight || null,
      bookingType: r.booking_type || null,
      trainClass: r.train_class || null,
      source: r.source,
      destination: r.destination,
      journeyDate: r.journey_date,
      passengerCount: r.passenger_count,
      status: r.status,
      assignedAdminId: r.assigned_admin_id,
      createdAt: r.created_at,
    }));

    if (cleanSearch) {
      const lower = cleanSearch.toLowerCase();
      mapped = mapped.filter(
        (m) =>
          m.reference.toLowerCase().includes(lower) ||
          m.source.toLowerCase().includes(lower) ||
          m.destination.toLowerCase().includes(lower) ||
          m.customerName.toLowerCase().includes(lower) ||
          m.customerPhone.toLowerCase().includes(lower)
      );
    }

    // List Tatkal first when booking_type exists, then nearest journey date
    if (sort === 'journey_asc') {
      mapped.sort((a, b) => {
        const aTatkal = a.bookingType === 'tatkal' ? 0 : 1;
        const bTatkal = b.bookingType === 'tatkal' ? 0 : 1;
        if (aTatkal !== bTatkal) return aTatkal - bTatkal;
        return (a.journeyDate || '').localeCompare(b.journeyDate || '');
      });
    }

    return {
      data: mapped,
      error: null,
    };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function getAdminBookingDetail(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data: booking, error: bErr } = await supabase
      .from('bookings')
      .select(
        'id, booking_reference, customer_id, travel_type, booking_type, train_number_or_name, train_class, boarding_station, flight, source, destination, journey_date, return_date, passenger_count, special_requirements, status, assigned_admin_id, created_at, updated_at'
      )
      .eq('id', bookingId)
      .maybeSingle();

    if (bErr) return { data: null, error: toFriendlyError(bErr) };
    if (!booking) return { data: null, error: 'Booking not found.' };

    const [
      { data: customer },
      { data: passengers },
      { data: quotations },
      { data: payments },
      { data: tickets },
      { data: history },
      { data: refund },
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone')
        .eq('id', booking.customer_id)
        .maybeSingle(),
      supabase
        .from('passengers')
        .select('id, full_name, age, gender, passenger_type, berth_preference')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }),
      supabase
        .from('quotations')
        .select(
          'id, amount, service_charge, discount, total_amount, currency, notes, offer, status, valid_until, accepted_at, created_at'
        )
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select(
          'id, amount, currency, utr_number, gateway_provider, status, rejection_reason, verified_at, created_at'
        )
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false }),
      supabase
        .from('tickets')
        .select('id, ticket_number, file_path, file_name, actual_ticket_cost, uploaded_at')
        .eq('booking_id', bookingId)
        .order('uploaded_at', { ascending: false }),
      supabase
        .from('booking_status_history')
        .select('id, old_status, new_status, remarks, created_at')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }),
      supabase.rpc('legacy_refund_summary', { p_booking: bookingId }),
    ]);

    return {
      data: {
        id: booking.id,
        reference: booking.booking_reference,
        customerName: customer?.full_name || '',
        customerPhone: customer?.phone || '',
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
        assignedAdminId: booking.assigned_admin_id,
        createdAt: booking.created_at,
        passengers: (passengers || []).map((p) => ({
          id: p.id,
          fullName: p.full_name,
          age: p.age,
          gender: p.gender,
          passengerType: p.passenger_type,
          berthPreference: p.berth_preference,
        })),
        quotations: (quotations || []).map((q) => ({
          id: q.id,
          amount: q.amount,
          serviceCharge: q.service_charge,
          discount: q.discount,
          totalAmount: q.total_amount,
          currency: q.currency,
          notes: q.notes,
          offer: q.offer || null,
          status: q.status,
          validUntil: q.valid_until,
        })),
        payments: (payments || []).map((p) => ({
          id: p.id,
          amount: p.amount,
          currency: p.currency,
          utrNumber: p.utr_number,
          gatewayProvider: p.gateway_provider,
          status: p.status,
          rejectionReason: p.rejection_reason,
          createdAt: p.created_at,
        })),
        tickets: (tickets || []).map((t) => ({
          id: t.id,
          ticketNumber: t.ticket_number,
          filePath: t.file_path,
          fileName: t.file_name,
          uploadedAt: t.uploaded_at,
        })),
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

export async function startBookingReview(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('start_booking_review', {
      p_booking_id: bookingId,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function startBookingProcessing(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('start_booking_processing', {
      p_booking_id: bookingId,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function confirmBooking(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('confirm_booking', {
      p_booking_id: bookingId,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function cancelAdminBooking(bookingId, remarks = '') {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('cancel_booking', {
      p_booking_id: bookingId,
      p_remarks: remarks ? remarks.trim() : null,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function listAdminCustomers() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    const { data: bookings, error: bErr } = await supabase
      .from('bookings')
      .select(
        'id, booking_reference, customer_id, travel_type, status, created_at'
      )
      .order('created_at', { ascending: false });

    if (bErr) return { data: [], error: toFriendlyError(bErr) };

    const customerIds = [
      ...new Set((bookings || []).map((b) => b.customer_id).filter(Boolean)),
    ];

    let profileMap = {};
    if (customerIds.length > 0) {
      const { data: profiles, error: pErr } = await supabase
        .from('profiles')
        .select('id, full_name, phone, created_at')
        .in('id', customerIds);
      if (pErr) return { data: [], error: toFriendlyError(pErr) };
      profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    }

    const bookingsByCustomer = {};
    for (const b of bookings || []) {
      if (!b.customer_id) continue;
      if (!bookingsByCustomer[b.customer_id]) bookingsByCustomer[b.customer_id] = [];
      bookingsByCustomer[b.customer_id].push({
        id: b.id,
        reference: b.booking_reference,
        travelType: b.travel_type,
        status: b.status,
        createdAt: b.created_at,
      });
    }

    const customers = customerIds.map((cid) => {
      const profile = profileMap[cid];
      const list = bookingsByCustomer[cid] || [];
      return {
        id: cid,
        fullName: profile?.full_name || 'Customer',
        phone: profile?.phone || '',
        createdAt: profile?.created_at || list[list.length - 1]?.createdAt || '',
        bookingCount: list.length,
        bookings: list,
      };
    });

    return { data: customers, error: null };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function listAdminQuotations() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    const { data, error } = await supabase
      .from('quotations')
      .select(
        `
        id,
        booking_id,
        amount,
        service_charge,
        discount,
        total_amount,
        currency,
        notes,
        status,
        valid_until,
        created_at,
        bookings (
          booking_reference,
          status
        )
      `
      )
      .order('created_at', { ascending: false });

    if (error) return { data: [], error: toFriendlyError(error) };

    return {
      data: (data || []).map((q) => ({
        id: q.id,
        bookingId: q.booking_id,
        bookingReference: q.bookings?.booking_reference || '',
        bookingStatus: q.bookings?.status || '',
        amount: q.amount,
        serviceCharge: q.service_charge,
        discount: q.discount,
        totalAmount: q.total_amount,
        currency: q.currency,
        notes: q.notes,
        status: q.status,
        validUntil: q.valid_until,
      })),
      error: null,
    };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function createDraftQuotation({
  bookingReference,
  amount,
  serviceCharge,
  notes,
  validUntil,
  offer,
}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data: booking, error: findErr } = await supabase
      .from('bookings')
      .select('id, status')
      .eq('booking_reference', bookingReference.trim())
      .maybeSingle();

    if (findErr) return { data: null, error: toFriendlyError(findErr) };
    if (!booking) {
      return { data: null, error: 'No booking found with that reference.' };
    }

    // After a refusal the booking has to go back to review before it can get a new quotation.
    if (booking.status === 'quotation_rejected') {
      const { error: reviewError } = await supabase.rpc('start_booking_review', { p_booking_id: booking.id });
      if (reviewError) return { data: null, error: toFriendlyError(reviewError) };
    }

    const { data, error } = await supabase.rpc('create_quotation', {
      p_booking_id: booking.id,
      p_amount: Number(amount),
      p_service_charge: Number(serviceCharge || 0),
      p_notes: notes ? notes.trim() : null,
      p_valid_until: new Date(validUntil).toISOString(),
      ...(offer ? { p_offer: offer } : {}),
    });

    if (error) return { data: null, error: toFriendlyError(error) };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function sendQuotation(quotationId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('send_quotation', {
      p_quotation_id: quotationId,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function expireOverdueQuotations() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };
  try {
    const { data, error } = await supabase.rpc('expire_quotations');
    return { data, error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function listAdminPayments() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    const { data, error } = await supabase
      .from('payments')
      .select(
        `
        id,
        booking_id,
        amount,
        currency,
        utr_number,
        gateway_provider,
        status,
        rejection_reason,
        verified_at,
        created_at,
        bookings (
          booking_reference,
          status
        ),
        quotations (
          collector_account_name,
          collector_upi_id
        ),
        payment_receipts (
          id,
          file_path,
          file_name,
          mime_type
        )
      `
      )
      .order('created_at', { ascending: false });

    if (error) return { data: [], error: toFriendlyError(error) };

    return {
      data: (data || []).map((p) => ({
        id: p.id,
        bookingId: p.booking_id,
        bookingReference: p.bookings?.booking_reference || '',
        amount: p.amount,
        currency: p.currency,
        utrNumber: p.utr_number,
        gatewayProvider: p.gateway_provider,
        status: p.status,
        rejectionReason: p.rejection_reason,
        verifiedAt: p.verified_at,
        submittedAt: p.created_at,
        collectorName: p.quotations?.collector_account_name || '',
        collectorUpiId: p.quotations?.collector_upi_id || '',
        receipt: p.payment_receipts?.[0] || null,
      })),
      error: null,
    };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function startPaymentVerification(paymentId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('start_payment_verification', {
      p_payment_id: paymentId,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function verifyPayment(paymentId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('verify_payment', {
      p_payment_id: paymentId,
      p_bank_verified: true,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function rejectPayment(paymentId, reason) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };
  try {
    const { error } = await supabase.rpc('reject_payment', {
      p_payment_id: paymentId,
      p_rejection_reason: reason.trim(),
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function getReceiptSignedUrl(receiptId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { url: null, error: notReady };

  try {
    const { data, error } = await supabase.functions.invoke(
      'get_signed_download_url',
      {
        body: { receipt_id: receiptId },
      }
    );
    if (error || !data?.signedUrl) {
      return {
        url: null,
        error: toFriendlyError(error, 'Unable to open receipt.'),
      };
    }
    return { url: data.signedUrl, error: null };
  } catch (err) {
    return { url: null, error: toFriendlyError(err) };
  }
}

export async function getTicketSignedUrlForAdmin(ticketId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { url: null, error: notReady };

  try {
    const { data, error } = await supabase.functions.invoke(
      'get_signed_download_url',
      {
        body: { ticket_id: ticketId },
      }
    );
    if (error || !data?.signedUrl) {
      return {
        url: null,
        error: toFriendlyError(error, 'Unable to prepare ticket download.'),
      };
    }
    return { url: data.signedUrl, error: null };
  } catch (err) {
    return { url: null, error: toFriendlyError(err) };
  }
}

export async function uploadConfirmedTicket({
  bookingId,
  ticketNumber,
  actualTicketCost,
  file,
}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const formData = new FormData();
    formData.append('booking_id', bookingId);
    formData.append('ticket_number', ticketNumber.trim());
    formData.append('actual_ticket_cost', String(actualTicketCost));
    formData.append('file', file);

    const { data, error } = await supabase.functions.invoke(
      'upload_confirmed_ticket',
      {
        body: formData,
      }
    );
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getMyPaymentDetails() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('get_my_payment_details');
    if (error) return { data: null, error: toFriendlyError(error) };
    if (!data || Object.keys(data).length === 0) {
      return { data: null, error: null };
    }
    return {
      data: {
        id: data.id,
        accountHolderName: data.account_holder_name || '',
        upiId: data.upi_id || '',
        qrPath: data.qr_path || '',
        updatedAt: data.updated_at || '',
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function updateMyPaymentDetails({ accountHolderName, upiId }) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };

  try {
    const { error } = await supabase.rpc('update_my_payment_details', {
      p_account_holder_name: accountHolderName.trim(),
      p_upi_id: upiId.trim(),
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function uploadAdminPaymentQr(file) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const formData = new FormData();
    formData.append('file', file);
    const { data, error } = await supabase.functions.invoke(
      'upload_admin_payment_qr',
      { body: formData }
    );
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getAdminRevenueReport({
  startDate = null,
  endDate = null,
  adminId = null,
  travelType = null,
  limit = 100,
  offset = 0,
} = {}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    const { data, error } = await supabase.rpc('get_admin_revenue_report', {
      p_start_date: startDate || null,
      p_end_date: endDate || null,
      p_admin_id: adminId || null,
      p_travel_type: travelType || null,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) return { data: [], error: toFriendlyError(error) };
    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows.map((r, idx) => ({
        id: r.booking_reference ? `${r.booking_reference}-${idx}` : String(idx),
        bookingReference: r.booking_reference || '',
        travelType: r.travel_type || '',
        passengerCount: r.passenger_count || 0,
        journeyDate: r.journey_date || '',
        bookingStatus: r.booking_status || '',
        grossPaid: Number(r.gross_paid || 0),
        refundedAmount: Number(r.refunded_amount || 0),
        totalPaid: Number(r.total_paid || 0),
        currency: r.currency || 'INR',
        ticketNumber: r.ticket_number || '',
        actualTicketCost:
          r.actual_ticket_cost === null || r.actual_ticket_cost === undefined
            ? null
            : Number(r.actual_ticket_cost),
        agencyEarning:
          r.agency_earning === null || r.agency_earning === undefined
            ? null
            : Number(r.agency_earning),
        collectorAdminId: r.collector_admin_id || '',
        collectingAdminName: r.collector_admin_name || '',
      })),
      error: null,
    };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function getAdminSignedUrl(bucket, path) {
  return getSignedDownloadUrl(bucket, path);
}

export async function listAdminTickets() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    const [{ data, error }, { data: bookings }] = await Promise.all([
      supabase
        .from('tickets')
        .select(
          `
          id,
          booking_id,
          ticket_number,
          file_path,
          file_name,
          uploaded_at,
          bookings (
            booking_reference,
            customer_id,
            travel_type,
            source,
            destination,
            journey_date,
            status
          )
        `
        )
        .order('uploaded_at', { ascending: false }),
      supabase
        .from('bookings')
        .select(
          'id, booking_reference, customer_id, travel_type, booking_type, train_class, source, destination, journey_date, status'
        )
        .in('status', ['booking_in_progress', 'confirmed']),
    ]);

    if (error) return { data: [], error: toFriendlyError(error) };

    const allCustomerIds = [
      ...new Set([
        ...(data || []).map((t) => t.bookings?.customer_id).filter(Boolean),
        ...(bookings || []).map((b) => b.customer_id).filter(Boolean),
      ]),
    ];
    let profileMap = {};
    if (allCustomerIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', allCustomerIds);
      profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    }

    const ticketBookingIds = new Set((data || []).map((t) => t.booking_id));
    const pendingTicketBookings = (bookings || [])
      .filter((b) => !ticketBookingIds.has(b.id))
      .map((b) => ({
        id: b.id,
        bookingReference: b.booking_reference,
        customerName: profileMap[b.customer_id]?.full_name || '',
        travelType: b.travel_type,
        bookingType: b.booking_type || null,
        trainClass: b.train_class || null,
        source: b.source,
        destination: b.destination,
        journeyDate: b.journey_date,
        status: b.status,
      }));

    return {
      data: (data || []).map((t) => ({
        id: t.id,
        bookingId: t.booking_id,
        bookingReference: t.bookings?.booking_reference || '',
        customerName: profileMap[t.bookings?.customer_id]?.full_name || '',
        source: t.bookings?.source || '',
        destination: t.bookings?.destination || '',
        journeyDate: t.bookings?.journey_date || '',
        bookingStatus: t.bookings?.status || '',
        ticketNumber: t.ticket_number || '',
        filePath: t.file_path,
        fileName: t.file_name,
        uploadedAt: t.uploaded_at,
      })),
      pendingTicketBookings,
      error: null,
    };
  } catch (err) {
    return { data: [], pendingTicketBookings: [], error: toFriendlyError(err) };
  }
}

export async function getAdminAgencySettings() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase
      .from('agency_settings')
      .select(
        'id, agency_name, phone, email, address, logo_path, payment_qr_path, upi_id, currency, tatkal_customer_cutoff_label, tatkal_max_passengers'
      )
      .limit(1)
      .maybeSingle();

    if (error) return { data: null, error: toFriendlyError(error) };
    if (!data) return { data: null, error: null };

    return {
      data: {
        agencyName: data.agency_name || '',
        phone: data.phone || '',
        email: data.email || '',
        address: data.address || '',
        logoPath: data.logo_path || '',
        upiId: data.upi_id || '',
        currency: data.currency || 'INR',
        tatkalCustomerCutOffLabel: data.tatkal_customer_cutoff_label || '',
        tatkalMaxPassengers: data.tatkal_max_passengers ?? 4,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function saveAdminAgencySettings(form) {
  const notReady = assertSupabaseReady();
  if (notReady) return { error: notReady };

  try {
    const parsedMax = Number(form.tatkalMaxPassengers);
    const { error } = await supabase.rpc('update_agency_settings', {
      p_agency_name: form.agencyName.trim(),
      p_phone: form.phone.trim(),
      p_email: form.email.trim(),
      p_address: form.address.trim() || null,
      p_upi_id: form.upiId.trim() || null,
      p_currency: form.currency.trim() || 'INR',
      p_tatkal_customer_cutoff_label:
        (form.tatkalCustomerCutOffLabel || '').trim() || null,
      p_tatkal_max_passengers:
        Number.isInteger(parsedMax) && parsedMax > 0 ? parsedMax : 4,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}

export async function uploadAgencyAsset(assetType, file) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const formData = new FormData();
    formData.append('asset_type', assetType);
    formData.append('file', file);

    const { data, error } = await supabase.functions.invoke(
      'upload_agency_asset',
      { body: formData }
    );
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getAdminReports() {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const [{ data: bookings, error: bErr }, { data: payments, error: pErr }] =
      await Promise.all([
        supabase.from('bookings').select('id, travel_type, status'),
        supabase.from('payments').select('id, amount, currency, status'),
      ]);

    if (bErr) return { data: null, error: toFriendlyError(bErr) };
    if (pErr) return { data: null, error: toFriendlyError(pErr) };

    const bRows = bookings || [];
    const pRows = payments || [];

    if (bRows.length === 0 && pRows.length === 0) {
      return { data: null, error: null };
    }

    const byStatus = {};
    const byTravelType = {};
    for (const b of bRows) {
      byStatus[b.status] = (byStatus[b.status] || 0) + 1;
      byTravelType[b.travel_type] = (byTravelType[b.travel_type] || 0) + 1;
    }

    const verifiedTotals = {};
    for (const p of pRows) {
      if (p.status === 'verified') {
        const cur = p.currency || 'INR';
        verifiedTotals[cur] = (verifiedTotals[cur] || 0) + Number(p.amount || 0);
      }
    }

    return {
      data: {
        totalBookings: bRows.length,
        byStatus,
        byTravelType,
        verifiedTotals,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function listAdminFeedback({ rating = '', limit = null } = {}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: [], error: notReady };

  try {
    let query = supabase
      .from('booking_feedback')
      .select('booking_id, customer_id, rating, comment, skipped, created_at')
      .eq('skipped', false)
      .order('created_at', { ascending: false });

    if (rating !== '' && rating !== null && rating !== undefined) {
      query = query.eq('rating', Number(rating));
    }

    if (limit && Number(limit) > 0) {
      query = query.limit(Number(limit));
    }

    const { data, error } = await query;
    if (error) return { data: [], error: toFriendlyError(error) };

    const rows = (data || []).filter((r) => !r.skipped);
    if (rows.length === 0) return { data: [], error: null };

    const bookingIds = [
      ...new Set(rows.map((r) => r.booking_id).filter(Boolean)),
    ];
    const customerIds = [
      ...new Set(rows.map((r) => r.customer_id).filter(Boolean)),
    ];

    let bookingMap = {};
    if (bookingIds.length > 0) {
      const { data: bookings } = await supabase
        .from('bookings')
        .select('id, booking_reference')
        .in('id', bookingIds);
      bookingMap = Object.fromEntries((bookings || []).map((b) => [b.id, b]));
    }

    let profileMap = {};
    if (customerIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', customerIds);
      profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    }

    return {
      data: rows.map((r) => ({
        bookingId: r.booking_id,
        bookingReference: bookingMap[r.booking_id]?.booking_reference || '',
        customerId: r.customer_id,
        customerName: profileMap[r.customer_id]?.full_name || '',
        rating: r.rating,
        comment: r.comment || '',
        skipped: Boolean(r.skipped),
        createdAt: r.created_at,
      })),
      error: null,
    };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}


