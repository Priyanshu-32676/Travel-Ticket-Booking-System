import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export async function listMyTickets() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: [],
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

  try {
    const { data, error } = await supabase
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
          travel_type,
          source,
          destination,
          journey_date
        )
      `
      )
      .order('uploaded_at', { ascending: false });

    if (error) {
      return { data: [], error: toFriendlyError(error) };
    }

    const mapped = (data || []).map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      bookingReference: row.bookings?.booking_reference || '',
      travelType: row.bookings?.travel_type || '',
      source: row.bookings?.source || '',
      destination: row.bookings?.destination || '',
      journeyDate: row.bookings?.journey_date || '',
      ticketNumber: row.ticket_number || '',
      filePath: row.file_path,
      fileName: row.file_name,
      uploadedAt: row.uploaded_at,
    }));

    return { data: mapped, error: null };
  } catch (err) {
    return { data: [], error: toFriendlyError(err) };
  }
}

export async function getConfirmedTicketSignedUrl(ticketId) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      url: null,
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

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
        error: toFriendlyError(error, 'Unable to prepare ticket download link.'),
      };
    }
    return { url: data.signedUrl, error: null };
  } catch (err) {
    return { url: null, error: toFriendlyError(err) };
  }
}
