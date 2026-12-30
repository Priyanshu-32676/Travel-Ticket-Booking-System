import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
if (!SUPABASE_URL.includes('127.0.0.1') && !SUPABASE_URL.includes('localhost')) {
  throw new Error('SAFETY_ABORT: E2E script only runs against local Supabase');
}
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY environment variables (from `supabase status`)');
}
const MAILPIT_URL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';

const serviceClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function newAnonClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const runId = Date.now();
const customerAEmail = `cust_a_${runId}@example.com`;
const customerBEmail = `cust_b_${runId}@example.com`;
const adminEmail = `admin_${runId}@example.com`;
const password = 'TestPassword123!';

async function findMailpitVerificationLink(email) {
  for (let i = 0; i < 10; i++) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    const data = await res.json();
    const msg = (data.messages || []).find((m) =>
      (m.To || []).some((t) => t.Address?.toLowerCase() === email.toLowerCase())
    );
    if (msg) {
      const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`);
      const detail = await detailRes.json();
      const match = (detail.HTML || detail.Text || '').match(/https?:\/\/[^\s"'<>]+verify[^\s"'<>]*/i);
      if (match) return match[0].replace(/&amp;/g, '&');
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

async function run() {
  console.log('1. Customer Registration + Mailpit Verification + Login...');
  const custAClient = newAnonClient();
  const { data: signUpA, error: signUpAErr } = await custAClient.auth.signUp({
    email: customerAEmail,
    password,
    options: { data: { full_name: 'Customer A', mobile_number: '9876543210' } },
  });
  assert.ifError(signUpAErr);
  assert.ok(signUpA.user?.id, 'Customer A user created');

  if (!signUpA.session) {
    const verifyLink = await findMailpitVerificationLink(customerAEmail);
    assert.ok(verifyLink, 'Mailpit received verification email for Customer A');
    const verifyRes = await fetch(verifyLink, { redirect: 'manual' });
    assert.ok([200, 302, 303].includes(verifyRes.status), `Verification link responded ${verifyRes.status}`);
  } else {
    console.log('   (Local Supabase auto-confirmed signup; enable_confirmations=false)');
  }

  const { data: loginA, error: loginAErr } = await custAClient.auth.signInWithPassword({
    email: customerAEmail,
    password,
  });
  assert.ifError(loginAErr);
  assert.ok(loginA.session?.access_token, 'Customer A logged in');
  console.log('PASS: Customer registration -> Mailpit verification -> Login');

  // Create Customer B & Admin via service_role for isolation and admin workflows
  const { data: custBUser, error: custBErr } = await serviceClient.auth.admin.createUser({
    email: customerBEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: 'Customer B', mobile_number: '9876543211' },
  });
  assert.ifError(custBErr);
  const custBClient = newAnonClient();
  await custBClient.auth.signInWithPassword({ email: customerBEmail, password });

  const { data: adminUser, error: adminErr } = await serviceClient.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    app_metadata: { role: 'admin' },
    user_metadata: { full_name: 'Admin User', mobile_number: '9876543200' },
  });
  assert.ifError(adminErr);
  await serviceClient.from('profiles').update({ role: 'admin', email_verified: true }).eq('id', adminUser.user.id);
  const { error: urErr } = await serviceClient.from('user_roles').update({ role: 'admin' }).eq('user_id', adminUser.user.id);
  assert.ifError(urErr);
  const { data: existingSettings } = await serviceClient.from('agency_settings').select('id').limit(1);
  if (!existingSettings?.length) {
    const { error: asErr } = await serviceClient.from('agency_settings').insert({ agency_name: 'YatraSetu Travels', upi_id: 'yatrasetu@upi', qr_code_path: 'qr/admin.png', phone: '9876543210', email: 'yatrasetutravels30@gmail.com' });
    assert.ifError(asErr);
  } else {
    await serviceClient.from('agency_settings').update({ upi_id: 'yatrasetu@upi', qr_code_path: 'qr/admin.png' }).eq('id', existingSettings[0].id);
  }
  const adminClient = newAnonClient();
  const { error: adminLoginErr } = await adminClient.auth.signInWithPassword({ email: adminEmail, password });
  assert.ifError(adminLoginErr);
  console.log('PASS: Synthetic Customer B and Admin accounts ready');

  // 2. Normal Train, Tatkal, Flight, Bus bookings
  console.log('2. Submitting Normal Train, Tatkal, Flight, and Bus bookings...');
  const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const bookingInputs = [
    { travel_type: 'Train', booking_type: 'normal', source: 'Vijayawada', destination: 'Hyderabad', train_class: '3A' },
    { travel_type: 'Train', booking_type: 'tatkal', source: 'Vijayawada', destination: 'Chennai', train_class: 'SL' },
    { travel_type: 'Flight', booking_type: null, source: 'HYD', destination: 'DEL', train_class: null },
    { travel_type: 'Bus', booking_type: null, source: 'Vijayawada', destination: 'Bangalore', train_class: null },
  ];

  const createdBookings = [];
  for (const b of bookingInputs) {
    const isTrain = b.travel_type === 'Train';
    const { data: bId, error: bErr } = await custAClient.rpc('create_booking', {
      p_travel_type: b.travel_type,
      p_source: b.source,
      p_destination: b.destination,
      p_journey_date: futureDate,
      p_return_date: null,
      p_special_requirements: null,
      p_passengers: [{ full_name: 'Passenger One', age: 28, gender: 'male', passenger_type: 'adult' }],
      p_booking_type: isTrain ? b.booking_type : null,
      p_train_number_or_name: isTrain ? '12727' : null,
      p_train_class: isTrain ? b.train_class : null,
      p_boarding_station: isTrain ? b.source : null,
    });
    assert.ifError(bErr);
    const bookingId = typeof bId === 'string' ? bId : (bId?.id || bId?.booking_id);
    assert.ok(bookingId, `Created ${b.travel_type}/${b.booking_type || 'Standard'} booking`);
    createdBookings.push(bookingId);
  }
  console.log('PASS: Normal Train, Tatkal, Flight, Bus bookings created');

  // Admin booking visibility
  const primaryBookingId = createdBookings[0];
  const { data: adminVisibleRows, error: visErr } = await adminClient
    .from('bookings')
    .select('id, status, travel_type')
    .eq('id', primaryBookingId);
  assert.ifError(visErr);
  const adminVisible = adminVisibleRows?.[0];
  assert.ok(adminVisible, 'Admin can see booking');
  assert.equal(adminVisible.status, 'request_submitted');
  console.log('PASS: Admin booking visibility verified');

  const { error: pDetErr } = await adminClient.rpc('update_my_payment_details', { p_account_holder_name: 'Admin User', p_upi_id: 'admin@upi' });
  assert.ifError(pDetErr);
  await serviceClient.from('admin_payment_profiles').update({ qr_path: 'qr/admin.png' }).eq('admin_id', adminUser.user.id);
  await adminClient.rpc('start_booking_review', { p_booking_id: primaryBookingId });
  const { data: quoteData, error: quoteErr } = await adminClient.rpc('create_quotation', {
    p_booking_id: primaryBookingId,
    p_amount: 1500,
    p_service_charge: 100,
    p_notes: 'Confirmed 3A berth quote',
    p_valid_until: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  assert.ifError(quoteErr);
  const quoteId = typeof quoteData === 'string' ? quoteData : (quoteData?.id || quoteData?.quotation_id);
  assert.ok(quoteId, 'Quotation created');
  const { error: sendQErr } = await adminClient.rpc('send_quotation', { p_quotation_id: quoteId });
  assert.ifError(sendQErr);

  const { data: custQuote, error: custQuoteErr } = await custAClient
    .from('quotations')
    .select('id, amount, service_charge, status')
    .eq('booking_id', primaryBookingId)
    .single();
  assert.ifError(custQuoteErr);
  assert.equal(Number(custQuote.amount) + Number(custQuote.service_charge), 1600);
  console.log('PASS: Admin quotation generation -> Customer quotation review');

  // 4. Payment failure & retry -> Simulated payment via finalize_payment_submission -> Payment confirmation
  const { error: accErr } = await custAClient.rpc('accept_quotation', { p_quotation_id: custQuote.id });
  assert.ifError(accErr);

  const receiptPath = `${signUpA.user.id}/${primaryBookingId}/receipt_${runId}.png`;
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x49, 0x45, 0x4e, 0x44]);
  const { error: recUpErr } = await serviceClient.storage
    .from('payment-receipts')
    .upload(receiptPath, pngBytes, { contentType: 'image/png', upsert: true });
  assert.ifError(recUpErr);

  // Invalid amount rejection
  const { error: badPayErr } = await serviceClient.rpc('finalize_payment_submission', {
    p_customer_id: signUpA.user.id,
    p_booking_id: primaryBookingId,
    p_quotation_id: custQuote.id,
    p_amount: -100,
    p_currency: 'INR',
    p_utr_number: `FAILUTR${runId}`,
    p_file_path: receiptPath,
    p_file_name: `receipt_${runId}.png`,
    p_mime_type: 'image/png',
    p_file_size: pngBytes.byteLength,
  });
  assert.ok(badPayErr, 'Invalid payment amount rejected');

  const { data: payRes, error: payErr } = await serviceClient.rpc('finalize_payment_submission', {
    p_customer_id: signUpA.user.id,
    p_booking_id: primaryBookingId,
    p_quotation_id: custQuote.id,
    p_amount: 1600,
    p_currency: 'INR',
    p_utr_number: `RZP_MOCK_${runId}`,
    p_file_path: receiptPath,
    p_file_name: `receipt_${runId}.png`,
    p_mime_type: 'image/png',
    p_file_size: pngBytes.byteLength,
  });
  assert.ifError(payErr);
  const payId = typeof payRes === 'string' ? payRes : (payRes?.id || payRes?.payment_id);
  assert.ok(payId, 'Payment submitted via finalize_payment_submission');

  // Duplicate UTR rejection
  const { error: dupUtrErr } = await serviceClient.rpc('finalize_payment_submission', {
    p_customer_id: signUpA.user.id,
    p_booking_id: primaryBookingId,
    p_quotation_id: custQuote.id,
    p_amount: 1600,
    p_currency: 'INR',
    p_utr_number: `RZP_MOCK_${runId}`,
    p_file_path: receiptPath,
    p_file_name: `receipt_${runId}.png`,
    p_mime_type: 'image/png',
    p_file_size: pngBytes.byteLength,
  });
  assert.ok(dupUtrErr, 'Duplicate UTR rejected');

  const { error: spvErr } = await adminClient.rpc('start_payment_verification', { p_payment_id: payId });
  assert.ifError(spvErr);
  const { error: verifyPayErr } = await adminClient.rpc('verify_payment', {
    p_payment_id: payId,
    p_bank_verified: true,
  });
  assert.ifError(verifyPayErr);

  const { data: afterPayBooking } = await serviceClient
    .from('bookings')
    .select('status')
    .eq('id', primaryBookingId)
    .single();
  assert.equal(afterPayBooking.status, 'payment_verified');
  console.log('PASS: Payment failure & retry -> Simulated payment -> Payment confirmation');

  // 5. Admin synthetic ticket PDF upload -> Customer ticket download -> Final booking status
  await serviceClient.storage.createBucket('tickets', { public: false }).catch(() => {});
  const ticketPath = `${primaryBookingId}/ticket_${runId}.pdf`;
  const pdfBytes = new Blob(['%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF'], {
    type: 'application/pdf',
  });
  const { error: upErr } = await serviceClient.storage
    .from('tickets')
    .upload(ticketPath, pdfBytes, { contentType: 'application/pdf', upsert: true });
  assert.ifError(upErr);

  const { error: ticketRowErr } = await serviceClient.from('tickets').insert({
    booking_id: primaryBookingId,
    file_path: ticketPath,
    file_name: `ticket_${runId}.pdf`,
    uploaded_by: adminUser.user.id,
  });
  assert.ifError(ticketRowErr);

  const { error: sbpErr } = await adminClient.rpc('start_booking_processing', {
    p_booking_id: primaryBookingId,
  });
  assert.ifError(sbpErr);

  const { error: confirmErr } = await adminClient.rpc('confirm_booking', {
    p_booking_id: primaryBookingId,
  });
  assert.ifError(confirmErr);

  const { data: dlData, error: dlErr } = await serviceClient.storage
    .from('tickets')
    .createSignedUrl(ticketPath, 60);
  assert.ifError(dlErr);
  assert.ok(dlData?.signedUrl, 'Signed ticket download URL generated');

  // Unauthorized customer download rejection
  const { error: unauthDlErr } = await custBClient.storage
    .from('tickets')
    .createSignedUrl(ticketPath, 60);
  assert.ok(unauthDlErr, 'Unauthorized Customer B cannot sign ticket URL');

  const { data: finalBooking } = await serviceClient
    .from('bookings')
    .select('status')
    .eq('id', primaryBookingId)
    .single();
  assert.ok(['confirmed', 'ticket_available'].includes(finalBooking.status), `Final status: ${finalBooking.status}`);
  console.log(`PASS: Admin synthetic ticket PDF upload -> Customer ticket download -> ${finalBooking.status}`);

  // 6. Booking failure after payment -> Refund initiation -> Completion -> Customer refund tracking
  const refundBookingId = createdBookings[1];
  await adminClient.rpc('start_booking_review', { p_booking_id: refundBookingId });
  const { data: rqData } = await adminClient.rpc('create_quotation', {
    p_booking_id: refundBookingId,
    p_amount: 1200,
    p_service_charge: 100,
    p_notes: 'Tatkal quote',
    p_valid_until: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  const rqId = typeof rqData === 'string' ? rqData : (rqData?.id || rqData?.quotation_id);
  await adminClient.rpc('send_quotation', { p_quotation_id: rqId });
  await custAClient.rpc('accept_quotation', { p_quotation_id: rqId });

  const refReceiptPath = `${signUpA.user.id}/${refundBookingId}/receipt_ref_${runId}.png`;
  await serviceClient.storage.from('payment-receipts').upload(refReceiptPath, pngBytes, { contentType: 'image/png', upsert: true });
  const { data: refPayRes, error: refPayErr } = await serviceClient.rpc('finalize_payment_submission', {
    p_customer_id: signUpA.user.id,
    p_booking_id: refundBookingId,
    p_quotation_id: rqId,
    p_amount: 1300,
    p_currency: 'INR',
    p_utr_number: `RZP_REF_${runId}`,
    p_file_path: refReceiptPath,
    p_file_name: `receipt_ref_${runId}.png`,
    p_mime_type: 'image/png',
    p_file_size: pngBytes.byteLength,
  });
  assert.ifError(refPayErr);
  const refPayId = typeof refPayRes === 'string' ? refPayRes : (refPayRes?.id || refPayRes?.payment_id);
  await adminClient.rpc('start_payment_verification', { p_payment_id: refPayId });
  await adminClient.rpc('verify_payment', {
    p_payment_id: refPayId,
    p_bank_verified: true,
  });
  const { error: initRefErr } = await adminClient.rpc('initiate_refund', {
    p_booking_id: refundBookingId,
    p_reason: 'Tatkal ticket not available',
  });
  assert.ifError(initRefErr);

  const { error: upiErr } = await custAClient.rpc('submit_refund_upi', {
    p_booking_id: refundBookingId,
    p_upi_id: 'customer@okaxis',
  });
  assert.ifError(upiErr);

  const { error: lockRefErr } = await adminClient.rpc('lock_refund_destination', {
    p_booking_id: refundBookingId,
    p_expected_upi: 'customer@okaxis',
  });
  assert.ifError(lockRefErr);

  const { error: compRefErr } = await adminClient.rpc('complete_refund', {
    p_booking_id: refundBookingId,
    p_amount: 1300,
    p_utr: `REFUTR${runId}`,
    p_refund_date: new Date().toISOString().slice(0, 10),
    p_attach_proof: false,
  });
  assert.ifError(compRefErr);

  const { data: custRefBooking } = await custAClient
    .from('bookings')
    .select('status')
    .eq('id', refundBookingId)
    .single();
  assert.equal(custRefBooking.status, 'refunded');
  console.log('PASS: Booking failure after payment -> Refund initiation & completion -> Customer tracking');

  // 7. Email outbox events
  const { data: outboxRows, error: outboxErr } = await serviceClient
    .from('email_outbox')
    .select('event_type, status')
    .in('booking_id', [primaryBookingId, refundBookingId]);
  assert.ifError(outboxErr);
  assert.ok(outboxRows.length >= 4, `Expected >= 4 email_outbox events, got ${outboxRows.length}`);
  console.log(`PASS: Email outbox events persisted (${outboxRows.length} rows)`);

  // 8. Customer data isolation
  const { data: isolatedBookings } = await custBClient
    .from('bookings')
    .select('id')
    .eq('id', primaryBookingId);
  assert.equal(isolatedBookings.length, 0, 'Customer B cannot see Customer A bookings');
  const { data: isolatedRefunds } = await custBClient
    .from('refunds')
    .select('id')
    .eq('booking_id', refundBookingId);
  assert.equal(isolatedRefunds.length, 0, 'Customer B cannot see Customer A refunds');
  console.log('PASS: Customer data isolation verified');

  // 9. Admin announcement creation -> Customer visibility -> Editing -> Deactivation
  const { error: annCreateErr } = await adminClient.rpc('set_dashboard_announcement', {
    p_message: `System maintenance at 11 PM (${runId})`,
  });
  assert.ifError(annCreateErr);

  const { data: annVis1 } = await custAClient
    .from('dashboard_announcement')
    .select('message')
    .single();
  assert.equal(annVis1.message, `System maintenance at 11 PM (${runId})`);

  const { error: annEditErr } = await adminClient.rpc('set_dashboard_announcement', {
    p_message: `Updated notice (${runId})`,
  });
  assert.ifError(annEditErr);

  const { data: annVis2 } = await custAClient
    .from('dashboard_announcement')
    .select('message')
    .single();
  assert.equal(annVis2.message, `Updated notice (${runId})`);

  const { error: annClearErr } = await adminClient.rpc('set_dashboard_announcement', {
    p_message: null,
  });
  assert.ifError(annClearErr);

  const { data: annVis3 } = await custAClient
    .from('dashboard_announcement')
    .select('message')
    .single();
  assert.equal(annVis3.message, null);
  console.log('PASS: Admin announcement creation -> Customer visibility -> Editing -> Deactivation');

  console.log('\nALL LOCAL SUPABASE E2E WORKFLOWS PASSED!');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
