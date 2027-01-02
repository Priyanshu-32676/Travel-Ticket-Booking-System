// A stand-in for the backend: sample people and rides, shaped exactly like the real database answers.
// Nothing here reaches a real server. Used by the browser tests and by screenshots.
export const BACKEND = process.env.VITE_SUPABASE_URL || 'https://sample-project.supabase.co';
const ref = new URL(BACKEND).hostname.split('.')[0];
export const ME = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const HOUR = 3600000;
const at = (hours) => new Date(Math.floor(Date.now() / 60000) * 60000 + hours * HOUR).toISOString();
const day = (days) => at(days * 24).slice(0, 10);

const KLU = { name: 'KL University Main Gate', address: 'Vaddeswaram, Guntur, Andhra Pradesh', lat: 16.4419, lon: 80.6226 };
const VJA = { name: 'Vijayawada Junction', address: 'Railway Station Road, Vijayawada, Andhra Pradesh', lat: 16.5186, lon: 80.6198 };
const GNT = { name: 'Guntur Bus Stand', address: 'Guntur, Andhra Pradesh', lat: 16.2983, lon: 80.4428 };
const HYD = { name: 'Miyapur Metro Station', address: 'Miyapur, Hyderabad, Telangana', lat: 17.4965, lon: 78.3731 };
const person = (name, rating = 4.8, review_count = 12, completed_rides = 27, verified = true) => ({ name, verified, rating, review_count, completed_rides });

const vehicle = (id, o) => ({
  id, owner_id: ME, vehicle_type: 'hatchback', manufacturer: 'Maruti Suzuki', model: 'Swift', registration_number: 'AP39GH7890', vehicle_colour: 'Silver',
  fuel_type: 'Petrol', registered_seating_capacity: 5, verification_status: 'approved', rejection_reason: null, is_active: true, created_at: at(-900), ...o,
});
const doc = (id, o) => ({
  id, owner_id: ME, vehicle_id: null, doc_category: 'identity_age', file_name: 'aadhaar-masked.pdf', mime_type: 'application/pdf', file_size: 240000,
  status: 'approved', expires_at: null, rejection_reason: null, created_at: at(-700), reviewed_at: at(-600), ...o,
});
const check = (item, status = 'approved', o = {}) => ({ item, status, required: true, reason: null, expires_at: null, document_id: status === 'not_submitted' ? null : `doc-${item}`, sent_at: at(-700), renewal: null, ...o });
const papers = (o = {}) => ['details', 'photo_front', 'photo_rear', 'photo_side', 'rc', 'insurance', 'pollution'].map((k) => check(k, 'approved', { expires_at: ['rc', 'insurance', 'pollution'].includes(k) ? day(200) : null, ...o[k] }));
const booking = (id, o) => ({
  id, booking_reference: `RB-${id.toUpperCase()}`, ride_id: `ride-${id}`, ride_reference: `RM-${id.toUpperCase()}`, role: 'passenger', status: 'CONFIRMED', status_reason: null,
  note: null, seats: 1, pickup_name: KLU.name, drop_name: VJA.name, pickup_lat: KLU.lat, pickup_lon: KLU.lon, drop_lat: VJA.lat, drop_lon: VJA.lon,
  departure_at: at(20), estimated_arrival_at: at(20.6), waiting_time_minutes: 10, arrived_at: null, created_at: at(-30), vehicle_type: 'hatchback',
  vehicle: 'Silver Maruti Suzuki Swift', registration: 'AP39GH7890', other: person('Arjun'), unread: 0, reviewed: false, ...o,
});
const ride = (id, o) => ({
  id, ride_reference: `RM-${id.toUpperCase()}`, rider_id: ME, vehicle_id: 'veh-1', pickup_name: KLU.name, pickup_address: KLU.address, pickup_lat: KLU.lat, pickup_lon: KLU.lon,
  destination_name: VJA.name, destination_address: VJA.address, destination_lat: VJA.lat, destination_lon: VJA.lon, departure_at: at(26), estimated_arrival_at: at(26.6),
  route_distance_meters: 14200, route_duration_seconds: 1700, existing_occupants: 1, seats_offered: 3, reserved_seats: 1, waiting_time_minutes: 10, max_detour_meters: 1000,
  luggage_allowance: 'small', helmet_available: false, notes: null, visibility: 'PUBLIC', status: 'PUBLISHED', cancellation_reason: null, created_at: at(-48),
  instant_booking: false, ac_available: true, smoking_allowed: false, pets_allowed: false, contribution_paise: 0, series_id: null, ...o,
});
const match = (id, o) => ({
  ride_id: id, ride_reference: `RM-${id.toUpperCase()}`, pickup_name: KLU.name, destination_name: VJA.name, pickup_lat: 16.44, pickup_lon: 80.62, dest_lat: 16.52, dest_lon: 80.62,
  departure_at: at(20), remaining_seats: 3, match_label: 'Exact Match', pickup_walk_meters: 120, drop_walk_meters: 300, time_gap_minutes: 10, is_provisional: false,
  visibility: 'PUBLIC', vehicle_type: 'hatchback', manufacturer: 'Maruti Suzuki', model: 'Swift', masked_registration: 'AP 39 •• 7890', helmet_available: false,
  luggage_allowance: 'medium', instant_booking: true, ac_available: true, distance_km: 14.2, duration_minutes: 28, driver: person('Arjun'), ...o,
});

export const flagsOff = { id: 1, public_rides_enabled: false, bookings_enabled: false, chat_enabled: false, live_location_enabled: false, college_rides_enabled: false, payments_enabled: false, car_paise_per_km: 800, two_wheeler_paise_per_km: 250, car_fee_percent: 20, two_wheeler_fee_percent: 8, transaction_fee_paise: 200, membership_enabled: true, vehicle_registration_enabled: true, maintenance_mode: false, ride_publishing_enabled: true, passenger_requests_enabled: true, car_pooling_enabled: true, bike_pooling_enabled: true, scooty_pooling_enabled: true, payment_timing: 'after', payment_mode: 'test', fraud_assistance_enabled: false, fraud_assistance_max_paise: 100000, scooter_fee_percent: 8, fee_tax_percent: 0, share_below_percent: 15, share_above_percent: 15, fuel_prices: { petrol: { paise: 10000, at: at(-20) } }, mileage_limits: { car: [6, 40], two_wheeler: [20, 100], electric_car: [3, 15], electric_two_wheeler: [10, 80] }, car_paise_per_km: 900, two_wheeler_paise_per_km: 350 };
export const TOKEN = 'a1'.repeat(32); // the secret part of a sample trip link
export const flagsOn = { ...flagsOff, college_rides_enabled: true, public_rides_enabled: true, bookings_enabled: true, chat_enabled: true, live_location_enabled: true };

export function sample() {
  const rides = [ride('a1'), ride('a2', { departure_at: at(50), series_id: 's1', reserved_seats: 0 }), ride('a3', { departure_at: at(-60), status: 'COMPLETED', reserved_seats: 2 }), ride('a4', { status: 'DRAFT', departure_at: at(90), reserved_seats: 0 })];
  const mine = [
    booking('b1', { status: 'IN_PROGRESS', departure_at: at(-0.2), estimated_arrival_at: at(0.4), unread: 2, arrived_at: at(-0.3) }),
    booking('b2', { departure_at: at(20), vehicle_type: 'motorcycle', vehicle: 'Orange Honda CB350', registration: 'AP39AB1234', other: person('Kiran', 4.6, 8, 15) }),
    booking('b3', { status: 'REQUESTED', departure_at: at(44), registration: 'AP 39 •• 2468', other: person('Sneha', null, 0, 1), pickup_lat: null, drop_lat: null }),
    booking('b4', { status: 'COMPLETED', departure_at: at(-70) }),
    booking('b5', { status: 'CANCELLED_BY_DRIVER', status_reason: 'Car needs a repair', departure_at: at(-120) }),
  ];
  const incoming = [
    booking('d1', { role: 'driver', status: 'REQUESTED', ride_id: 'a1', seats: 1, note: 'One small bag', other: person('Meera', 4.9, 5, 9), departure_at: at(26), pickup_lat: null, drop_lat: null }),
    booking('d2', { role: 'driver', status: 'CONFIRMED', ride_id: 'a1', other: person('Rahul', 4.4, 3, 6), departure_at: at(26), unread: 1 }),
    booking('d3', { role: 'driver', status: 'COMPLETED', ride_id: 'a3', other: person('Divya', 5, 2, 4), departure_at: at(-60) }),
  ];
  const vehicles = [vehicle('veh-1'), vehicle('veh-2', { vehicle_type: 'motorcycle', manufacturer: 'Honda', model: 'CB350', registration_number: 'AP39AB1234', vehicle_colour: 'Orange', registered_seating_capacity: 2, verification_status: 'pending' }),
    vehicle('veh-3', { vehicle_type: 'suv', manufacturer: 'Tata', model: 'Nexon', registration_number: 'AP39LM3344', vehicle_colour: 'Grey', verification_status: 'rejected', rejection_reason: 'The number plate photo is not readable' })];
  const documents = [
    doc('doc-1'), doc('doc-2', { doc_category: 'driving_licence', file_name: 'licence.jpg', expires_at: day(18) }),
    doc('doc-3', { doc_category: 'rc', vehicle_id: 'veh-1', file_name: 'rc-swift.pdf' }), doc('doc-4', { doc_category: 'insurance', vehicle_id: 'veh-1', file_name: 'insurance.pdf', expires_at: day(200) }),
    doc('doc-5', { doc_category: 'rc', vehicle_id: 'veh-2', file_name: 'rc-bike.jpg', status: 'pending' }),
    doc('doc-6', { doc_category: 'insurance', vehicle_id: 'veh-3', file_name: 'nexon-policy.jpg', status: 'rejected', rejection_reason: 'The expiry date is blurred. Please send a clear photo.', expires_at: day(90) }),
  ];
  const member = { id: 'm1', user_id: ME, display_name: 'Priya Sample', membership_status: 'active', identity_verification_status: 'approved', adult_verified_at: at(-600), phone_verified_at: at(-600), suspended_at: null, suspension_reason: null, created_at: at(-900) };
  const verification = {
    profile: { ...member, legal_name: 'Priya Sample', date_of_birth: '2003-05-05', city: 'Vijayawada', state: 'Andhra Pradesh', member_category: 'college_student', safety_accepted_at: at(-900), driver_guidelines_accepted_at: at(-600) }, phone: '9000000001', email: 'sample@example.com',
    student: { college_name: 'Sample College of Engineering', roll_number: 'S-1024', course: 'B.Tech CSE', academic_year: 3, graduation_year: 2028, college_email: null },
    badges: { member: true, student: false, driver: true },
    member: [check('profile'), check('identity'), check('profile_photo'), check('phone'), check('membership')], student_checks: [check('student_details'), check('college_id', 'rejected', { reason: 'The year is not readable' })],
    driver: [check('driving_licence', 'approved', { expires_at: day(18) }), check('driver_guidelines')], licence_classes: ['MCWG', 'LMV'],
    vehicles: [{ ...vehicles[0], checks: papers(), ready: true }, { ...vehicles[1], checks: papers({ details: { status: 'pending' }, rc: { status: 'under_review' }, photo_side: { status: 'not_submitted', document_id: null } }), ready: false },
      { ...vehicles[2], checks: papers({ details: { status: 'rejected', reason: 'The number plate photo is not readable' }, photo_front: { status: 'resubmission_required', reason: 'The number plate is not readable' }, insurance: { status: 'expired', expires_at: day(-3) } }), ready: false }]
      .map((v) => ({ manufacturing_year: 2021, has_ac: true, boot_space: 'small', ...v })),
    requests: [{ id: 'rq1', vehicle_id: 'veh-3', category: 'vehicle_photo', side: 'front', instructions: 'Send a new front photo with today\'s code.', needs_code: true, created_at: at(-10) }], conflicts: 0, rides_to_fix: 0,
    history: [{ action: 'REVIEW_DOCUMENT_REJECTED', item: 'college_id', previous_status: 'under_review', new_status: 'rejected', reason: 'The year is not readable', created_at: at(-20) }, { action: 'SEND_DOCUMENT', item: 'college_id', previous_status: 'not_submitted', new_status: 'pending', reason: null, created_at: at(-40) }],
  };
  const request = (id, o) => ({ id, passenger_id: ME, pickup_name: KLU.name, pickup_address: KLU.address, pickup_lat: KLU.lat, pickup_lon: KLU.lon, destination_name: GNT.name, destination_address: GNT.address, destination_lat: GNT.lat, destination_lon: GNT.lon,
    desired_departure_at: at(30), flex_minutes: 60, required_seats: 1, preferred_vehicle_category: 'any', max_walking_meters: 1000, luggage_allowance: 'small', visibility: 'PUBLIC', notes: null, status: 'OPEN', expires_at: at(32), created_at: at(-5), ...o });
  const trip = { pickup_name: KLU.name, destination_name: VJA.name };
  const people = [{ user_id: OTHER, name: 'Ravi Kumar', phone: '9000000002', status: 'pending', identity: 'pending', phone_verified: false, created_at: at(-60), pending_documents: 3, vehicles: 1, driver_ready: false }, { user_id: ME, name: 'Priya Sample', phone: '9000000001', status: 'active', identity: 'approved', phone_verified: true, created_at: at(-900), pending_documents: 0, vehicles: 3, driver_ready: true }];
  const adminLists = {
    members: people, drivers: people,
    vehicles: [{ id: 'veh-9', user_id: OTHER, owner: 'Ravi Kumar', vehicle: 'Silver Maruti Suzuki Swift', vehicle_type: 'hatchback', registration: 'AP39GH7890', capacity: 5, fuel: 'Petrol', status: 'pending', is_active: true, reason: null, created_at: at(-50) }],
    documents: [{ id: 'doc-10', user_id: OTHER, owner: 'Ravi Kumar', category: 'driving_licence', status: 'pending', expires_at: day(400), reason: null, mime_type: 'image/png', vehicle: null, registration: null, created_at: at(-50) }, { id: 'doc-11', user_id: OTHER, owner: 'Ravi Kumar', category: 'rc', status: 'pending', expires_at: null, reason: null, mime_type: 'image/png', vehicle: 'Maruti Suzuki Swift', registration: 'AP39GH7890', created_at: at(-20) }],
    rides: [{ id: 'a1', reference: 'RM-A1', status: 'PUBLISHED', driver: 'Arjun', ...trip, departure_at: at(26), seats_offered: 3, reserved_seats: 1 }, { id: 'a9', reference: 'RM-A9', status: 'IN_PROGRESS', driver: 'Kiran', ...trip, departure_at: at(-0.5), seats_offered: 1, reserved_seats: 1 }, { id: 'a3', reference: 'RM-A3', status: 'COMPLETED', driver: 'Arjun', ...trip, departure_at: at(-60), seats_offered: 3, reserved_seats: 2 }],
    bookings: [{ id: 'b1', reference: 'RB-B1', ride_reference: 'RM-A9', status: 'IN_PROGRESS', reason: null, seats: 1, passenger: 'Priya Sample', driver: 'Arjun', ...trip, departure_at: at(-0.2), created_at: at(-30) }, { id: 'b5', reference: 'RB-B5', ride_reference: 'RM-A4', status: 'CANCELLED_BY_DRIVER', reason: 'Car needs a repair', seats: 1, passenger: 'Priya Sample', driver: 'Sneha', ...trip, departure_at: at(-120), created_at: at(-140) }],
    requests: [{ id: 'q1', passenger: 'Priya Sample', status: 'OPEN', ...trip, departure_at: at(30), seats: 1, created_at: at(-5), invites: 1 }],
    audit: [{ id: 'x1', action: 'REVIEW_DOCUMENT_APPROVED', actor: 'Team Reviewer', target: 'Ravi Kumar', reason: null, created_at: at(-2) }, { id: 'x2', action: 'SET_FLAG', actor: 'Team Reviewer', target: 'public_rides_enabled', reason: 'Closed until the legal checks are done', created_at: at(-60) }],
  };
  const reviewed = (o) => ({ id: 'rv1', rating: 5, comment: 'On time and careful driver.', is_hidden: false, created_at: at(-80), reviewer: 'Meera S', reviewee: 'Arjun R', booking_reference: 'RB-D3', ...o });
  return {
    role: 'customer', flags: flagsOff,
    tables: {
      profiles: [{ id: ME, full_name: 'Priya Sample', phone: '9000000001', email: 'sample@example.com' }],
      ride_saved_places: [{ id: 's1', label: 'College', name: KLU.name, address: KLU.address, state: 'Andhra Pradesh', lat: KLU.lat, lon: KLU.lon }, { id: 's2', label: 'Home', name: GNT.name, address: GNT.address, state: 'Andhra Pradesh', lat: GNT.lat, lon: GNT.lon }],
      ride_emergency_contacts: [{ id: 'e1', name: 'Amma', phone: '9000000009' }],
      ride_notifications: [
        { id: 'n1', event_type: 'BOOKING_CONFIRMED', title: 'Seat confirmed', body: 'Kiran accepted your request for ride RM-B2.', is_read: false, created_at: at(-2) },
        { id: 'n2', event_type: 'REQUEST_INVITE', title: 'A driver is going your way', body: 'Ride RM-C1 leaves tomorrow. Open Request a Ride to see it.', is_read: false, created_at: at(-4) },
        { id: 'n3', event_type: 'MEMBERSHIP_SUBMITTED', title: 'RideMate Registration Received', body: 'Your RideMate membership is pending verification.', is_read: true, created_at: at(-900) },
      ],
      ride_messages: [ // newest first, as the site asks for them
        { id: 'g3', sender_id: OTHER, body: 'I can see you. White gate side.', read_at: null, created_at: at(-0.35) },
        { id: 'g2', sender_id: ME, body: 'I am at the pickup point', read_at: null, created_at: at(-0.4) },
        { id: 'g1', sender_id: OTHER, body: 'Hello, I am waiting near the main gate.', read_at: at(-0.4), created_at: at(-0.5) },
      ],
      ride_payout_accounts: [],
    },
    rpc: {
      my_staff_session: 'ok', get_staff_security: { state: 'ok', required: false, super_admin: true, recovery_left: 0, sessions: [{ since: at(-30), last_used: at(-1), device: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', this: true }], staff: [{ name: 'Sample Admin', second_step: false }] },
      get_my_ride_profile: verification.profile, get_ride_eligibility: { passenger_eligible: true, college_verified: false, membership_status: 'active' },
      get_my_ride_verification: verification, start_ride_photo_code: { code: 'YS4821', expires_at: at(0.5) },
      get_my_ride_vehicles: vehicles, get_my_ride_documents: documents, get_my_rides: rides,
      get_ride_for_edit: (a) => ({ id: a.p_ride_id, ride_reference: `RM-${a.p_ride_id.toUpperCase()}`, status: a.p_ride_id === 'a4' ? 'DRAFT' : 'PUBLISHED', vehicle_id: 'veh-1', pickup: { ...KLU, state: 'Andhra Pradesh' }, destination: { ...VJA, state: 'Andhra Pradesh' }, stops: [], departure_at: at(50), occupants: 1, seats: 2,
        waiting_minutes: 10, max_detour: 1000, luggage: 'medium', helmet: false, instant: false, ac: true, smoking: false, pets: false, notes: 'Two bags fit in the boot.', community_id: null, has_passengers: a.p_ride_id === 'a1' }),
      reopen_ride: { status: 'DRAFT' }, change_ride_draft: { status: 'DRAFT' }, configure_ride: {}, update_ride: { told: 1 }, publish_ride: { ride_reference: 'RM-A2' },
      get_ride_communities: { enabled: true, communities: [{ id: 'k1', name: 'Sample College of Engineering', kind: 'college', city: 'Guntur', state: 'Andhra Pradesh', status: 'approved', reason: null, places: [{ name: 'Main gate', lat: 16.44, lon: 80.62 }] }, { id: 'k2', name: 'Sample Tech Park', kind: 'workplace', city: 'Vijayawada', state: 'Andhra Pradesh', status: null, reason: null, places: [] }] },
      get_ride_admin_communities: { communities: [{ id: 'k1', name: 'Sample College of Engineering', kind: 'college', city: 'Guntur', state: 'Andhra Pradesh', is_active: true, members: 1, places: [{ name: 'Main gate', lat: 16.44, lon: 80.62 }] }], people: [{ id: 'cv1', user_id: OTHER, name: 'Ravi Kumar', community: 'Sample College of Engineering', status: 'pending', student: true, created_at: at(-5) }, { id: 'cv2', user_id: ME, name: 'Priya Sample', community: 'Sample College of Engineering', status: 'approved', student: false, created_at: at(-90) }] },
      get_my_sent_ride_invites: [{ request_id: 'q8', ride_id: 'a2', ride_reference: 'RM-A2', departure_at: at(50), ...trip, passenger: person('Chitra', 4.5, 2, 3), seats: 1, sent_at: at(-3), suggested_pickup: 'Tadepalli bus stop', suggested_drop: null, note: null, booking_id: null, state: 'PENDING' }],
      get_nearby_ride_requests: [{ request_id: 'q7', seats: 1, wanted_at: at(27), flex_minutes: 120, vehicle: null, luggage: 'small', distance_km: 3, trip_km: 31, heading: 'south' }],
      get_ride_trip_shares: [{ id: 'ts1', created_at: at(-1), expires_at: at(3), open_count: 2 }], create_ride_trip_share: { id: 'ts2', token: TOKEN, expires_at: at(3) }, accept_ride_invite: { booking_id: 'b2', status: 'CONFIRMED' },
      get_ride_track: () => track(),
      get_shared_ride_trip: (a) => (a.p_token === TOKEN ? { traveller: 'Priya', is_driver: false, status: 'IN_PROGRESS', expires_at: at(2), driver: 'Arjun', from: KLU.name, to: VJA.name, departure_at: at(-0.2), estimated_arrival_at: at(0.4), started_at: at(-0.2), completed_at: null, vehicle: 'Silver Maruti Suzuki Swift', vehicle_type: 'hatchback', registration: 'AP39GH7890', position: { lat: 16.47, lon: 80.615, accuracy_meters: 14, updated_at: at(0) } } : null),
      get_my_ride_bookings: (a) => (a.p_booking_id ? [...mine, ...incoming].filter((b) => b.id === a.p_booking_id) : a.p_as === 'driver' ? incoming : mine),
      get_my_passenger_ride_requests: [request('q1'), request('q2', { status: 'CANCELLED', desired_departure_at: at(-90) })],
      get_my_ride_invites: [{ request_id: 'q1', ride_id: 'c1', ride_reference: 'RM-C1', departure_at: at(30.3), driver: person('Lakshmi', 4.7, 21, 40), pickup_name: KLU.name, destination_name: GNT.name, vehicle_type: 'sedan', vehicle: 'White Honda City', remaining_seats: 2, instant_booking: false, created_at: at(-4), note: 'I wait near the tea stall.', suggested_pickup: 'Tadepalli bus stop', suggested_drop: null, pickup_walk_meters: 350, drop_walk_meters: 0 }],
      get_requests_for_ride: [{ request_id: 'q9', seats: 1, wanted_at: at(26.2), trip_km: 12, pickup_walk_meters: 0, drop_walk_meters: 500, passenger: person('Ravi', 4.2, 4, 7), invited: false }],
      get_matching_rides: [match('c1'), match('c2', { vehicle_type: 'motorcycle', manufacturer: 'Honda', model: 'CB350', masked_registration: 'AP 39 •• 1234', remaining_seats: 1, helmet_available: true, ac_available: false, luggage_allowance: 'small', match_label: 'On Your Route', pickup_walk_meters: 450, time_gap_minutes: 35, departure_at: at(20.6), instant_booking: false, driver: person('Kiran', 4.6, 8, 15) }),
        match('c3', { vehicle_type: 'suv', manufacturer: 'Tata', model: 'Nexon', masked_registration: 'AP 39 •• 3344', match_label: 'Nearby Pickup', pickup_walk_meters: 2300, drop_walk_meters: 900, time_gap_minutes: 80, departure_at: at(21.5), instant_booking: false, driver: person('Sneha', null, 0, 1) })],
      get_ride_details: (a) => ({ id: a.p_ride_id, ride_reference: 'RM-C1', status: 'PUBLISHED', visibility: 'PUBLIC', is_owner: false, my_booking_id: null, pickup_name: KLU.name, destination_name: VJA.name, pickup_lat: 16.44, pickup_lon: 80.62, dest_lat: 16.52, dest_lon: 80.62,
        stops: ['Tadepalli'], stop_times: [at(20.2)], max_detour_meters: 1000, departure_at: at(20), estimated_arrival_at: at(20.5), distance_km: 14.2, duration_minutes: 28, remaining_seats: 3, seats_offered: 3, waiting_time_minutes: 10, luggage_allowance: 'medium', notes: 'I stop at the petrol pump for two minutes.',
        helmet_available: false, instant_booking: false, ac_available: true, smoking_allowed: false, pets_allowed: false, vehicle_type: 'hatchback', manufacturer: 'Maruti Suzuki', model: 'Swift', vehicle_colour: 'Silver', masked_registration: 'AP 39 •• 7890', driver: person('Arjun') }),
      get_ride_contributions: {}, get_ride_booking_payment: { amount_paise: 0, state: 'unpaid', enabled: false }, get_my_ride_reports: [{ id: 's1', report_reference: 'RS-1001', category: 'no_show', status: 'IN_REVIEW', created_at: at(-20), decide_by: at(148), booking_reference: 'RB-B4', files: 1, claim: null, outcome: null },
        { id: 's2', report_reference: 'RS-0997', category: 'extra_charges', status: 'RESOLVED', created_at: at(-400), decide_by: at(-232), booking_reference: 'RB-B3', files: 0, claim: null, outcome: 'We spoke to both of you. The driver was warned, and the extra money was returned.' }],
      accept_ride_policies: { accepted: true }, submit_ride_report: { report_id: 's9', report_reference: 'RS-1009' },
      get_my_ride_account_actions: [{ id: 'act1', action_reference: 'RA-1001', action: 'warning', reason: 'A passenger waited 40 minutes. Please tell passengers early when you are late.', created_at: at(-70), ends_at: null, lifted_at: null, vehicle: null, appeal: null }],
      request_ride_booking: { booking_id: 'b3', status: 'REQUESTED' }, issue_ride_start_code: { code: '482913' }, send_ride_message: { id: 'g4' }, mark_ride_messages_read: 1,
      get_my_ride_notice_settings: { rides: true, chat: true, email: true, push: true, promotions: false, email_on: true, sms_on: false, push_key: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', devices: [{ endpoint: 'https://fcm.googleapis.com/fcm/send/old', label: 'Chrome on Android' }] },
      get_my_ride_invite: { code: 'ab12cd34ef', joined: 2, communities: [{ id: 'k1', name: 'Sample College of Engineering' }] },
      check_ride_functions: { asked: true },
      get_ride_health: {
        at: at(0), super: true, live_members: 14,
        problems: [{ key: 'function_down', level: 'red', detail: 'ridemate_geo' }, { key: 'refund_waiting', level: 'red', detail: '1' }, { key: 'email_failed', level: 'amber', detail: '2' }],
        jobs: [{ name: 'ridemate-reminders-every-15-minutes', last_at: at(-0.2), last_status: 'succeeded', runs: 96, failed: 0, active: true, late: false, message: null }, { name: 'ridemate-payment-sync-every-5-minutes', last_at: at(-0.05), last_status: 'succeeded', runs: 288, failed: 1, active: true, late: false, message: 'ERROR: canceling statement due to statement timeout' }, { name: 'ridemate-clean-up-nightly', last_at: null, last_status: null, runs: 0, failed: 0, active: false, late: null, message: null }],
        functions: [{ name: 'ridemate_geo', asked_at: at(-0.3), waiting: false, status: 503, silent: false }, { name: 'ridemate_payment', asked_at: at(-0.3), waiting: false, status: 401, silent: false }, { name: 'send_ridemate_notices', asked_at: at(-0.3), waiting: false, status: null, silent: true }],
        calls: { since: at(-6), ok: 750, refused: 2, failed: 1, silent: 13, last_bad: at(-1) }, storage: { files: 38, bytes: 10976140 },
        database: { bytes: 35845811, connections: 19, connections_max: 60, up_since: at(-300), version: '17.4', slowest_seconds: 0 }, geo: { credits: 412, limit: 2700, errors: 0, calls: 210, refused: 0, paused: false },
        email: { limit: 300, tickets_sent: 11, rides_sent: 25, waiting: 1, oldest_waiting: at(-0.1), tickets_failed: 0, skipped: 0 }, notices: { devices: 61, push_sent: 40, failures: [{ channel: 'email', error: 'NO_RECIPIENT_EMAIL', n: 2, last_at: at(-20) }] },
        security: { staff: 3, staff_without_app: 1, staff_sessions: 4, staff_refused: 2, bad_signatures: 0, bad_codes: 0, recovery_used: 0, settings_changed: 5, documents_opened: 12, curious: 0, at_limit: 0, flooded: 0, backup: { made_on: '2026-12-28', restored: false, tested_on: null } },
        payments: { enabled: true, mode: 'test', open: 1, oldest_open: at(-0.4), payout_due: 2, payout_due_paise: 45000, oldest_payout: at(-30), refund_due: 1, oldest_refund: at(-90), on_hold: 0 },
        alerts: [{ title: 'RideMate needs your attention', body: 'Refunds are waiting for more than 3 days: 1. Open System health to see what to do.', created_at: at(-3) }],
      },
      get_ride_communication: {
        email: true, push: true, push_ready: true, sms: false, unpaid_limit: 0, unpaid_days: 7, super: true, notices: 412, unread: 96, unpaid: { rides: 2, members: 1, paise: 54400 },
        counts: { email_delivered: 118, email_sent: 9, email_bounced: 1, email_failed: 2, email_skipped: 14, push_sent: 231, push_failed: 3, push_pending: 1 }, members: { all: 214, with_device: 61, promotions_on: 18, email_off: 7, rides_off: 2, chat_off: 5 },
        jobs: [{ name: 'ridemate-reminders-every-15-minutes', last_at: at(-0.2), runs: 380, failed: 0, message: null }, { name: 'ridemate-payment-reminder-daily', last_at: at(-20), runs: 7, failed: 1, message: 'ERROR: canceling statement due to statement timeout' }],
        runs: [{ id: 2, ran_at: at(-0.2), counts: { ride_soon: 1, ride_tomorrow: 3, unread: 0 }, errors: {} }, { id: 1, ran_at: at(-0.5), counts: { ride_soon: 0 }, errors: { unread: 'canceling statement due to statement timeout' } }],
        announcements: [{ id: 'an1', kind: 'service', audience: 'everyone', title: 'New meeting point at the main gate', recipients: 214, created_at: at(-60), withdrawn_at: null }],
      },
      get_ride_deliveries: (a) => [
        { id: 'dl1', channel: 'email', status: 'sent', outcome: 'delivered', error: null, title: 'Your seat is confirmed', member: 'Priya', attempts: 1, created_at: at(-1), sent_at: at(-1) },
        { id: 'dl2', channel: 'push', status: 'failed', outcome: null, error: 'TIMEOUT', title: 'New message', member: 'Ravi', attempts: 1, created_at: at(-2), sent_at: null },
      ].filter((d) => (!a.p_channel || d.channel === a.p_channel) && (!a.p_status || d.status === a.p_status)),
      get_ride_unpaid: [{ user_id: OTHER, passenger: 'Ravi Kumar', booking_reference: 'RB-U1', total_paise: 27200, completed_at: at(-100), reminders: 2, member_unpaid: 2, test: false }],
      send_ride_test_notice: { email: true, devices: 1 }, send_ride_announcement: { id: 'an2', recipients: 214 }, set_ride_communication: {}, report_driver_absent: { status: 'CANCELLED_BY_DRIVER' },
      get_my_ride_counts: { notifications: 2, messages: 3, booking_requests: 1, invites: 1 },
      get_my_ride_conversations: [
        { booking_id: 'b1', booking_reference: 'RB-B1', status: 'IN_PROGRESS', role: 'passenger', pickup_name: KLU.name, drop_name: VJA.name, departure_at: at(-0.2), other: person('Arjun'), last_body: 'I can see you. White gate side.', last_at: at(-0.35), last_mine: false, unread: 2 },
        { booking_id: 'd2', booking_reference: 'RB-D2', status: 'CONFIRMED', role: 'driver', pickup_name: KLU.name, drop_name: VJA.name, departure_at: at(26), other: person('Rahul', 4.4, 3, 6), last_body: 'Can I bring a small bag?', last_at: at(-3), last_mine: false, unread: 1 },
        { booking_id: 'b2', booking_reference: 'RB-B2', status: 'CONFIRMED', role: 'passenger', pickup_name: KLU.name, drop_name: VJA.name, departure_at: at(20), other: person('Kiran', 4.6, 8, 15), last_body: null, last_at: null, last_mine: false, unread: 0 },
      ],
      get_ride_booking_timeline: [{ status: 'REQUESTED', at: at(-30), by: 'you' }, { status: 'CONFIRMED', at: at(-29), by: 'driver' }, { status: 'DRIVER_ARRIVED', at: at(-0.3), by: 'driver' }, { status: 'IN_PROGRESS', at: at(-0.2), by: 'driver' }],
      get_my_ride_reviews: [{ id: 'mr1', booking_id: 'd3', rating: 5, comment: 'Polite and on time.', created_at: at(-60), as: 'driver', pickup_name: KLU.name, drop_name: VJA.name }, { id: 'mr2', rating: 4, comment: null, created_at: at(-300), as: 'passenger', pickup_name: KLU.name, drop_name: GNT.name }],
      get_my_ride_blocks: [{ user_id: OTHER, blocked_at: at(-200), name: 'Vikram' }],
      get_nearby_rides: [{ ride_id: 'c1', pickup_name: KLU.name, destination_name: VJA.name, departure_at: at(20), remaining_seats: 2, pickup_walk_meters: 1500, vehicle_type: 'hatchback', manufacturer: 'Maruti Suzuki', model: 'Swift', driver: person('Arjun') }],
      get_popular_ride_routes: [{ pickup_name: KLU.name, destination_name: VJA.name, rides: 41, pickup_lat: 16.44, pickup_lon: 80.62, dest_lat: 16.52, dest_lon: 80.62 }],
      get_ride_admin_metrics: { waiting: { members: 3, vehicles: 1, documents: 5, expiring: 2, reports: 2, urgent: 1, oldest_document_at: at(-52) }, period: { new_members: 38, rides: 64, completed_rides: 41, cancelled_rides: 6, requests: 22, bookings: 86, accepted: 71, reports: 3 } },
      get_ride_review_counts: { appeals: 1, claims: 1, corrected: 1, identity: 2, student: 1, driver: 1, photos: 3, papers: 2, insurance: 0, members: 3, vehicles: 1, conflicts: 1, rides: 1, reports: 2, urgent: 1, expired: 1, resubmission: 1, suspended: 0, suspended_members: 0, suspended_vehicles: 0 },
      get_ride_review_queue: (a) => {
        const row = (id, category, o) => ({ id, user_id: OTHER, owner: 'Ravi Kumar', applicant_category: 'working_professional', category, side: null, status: 'pending', reason: null, expires_at: null, created_at: at(-50), vehicle: null, registration: null, reviewer: null, earlier_decisions: 1, corrected: false, missing: ['phone', 'membership'], ...o });
        const bike = { vehicle: 'Maruti Suzuki Swift', registration: 'AP39GH7890', missing: ['insurance', 'photo_side'] };
        return { driver: [row('doc-10', 'driving_licence', { side: 'front', expires_at: day(400) })], papers: [row('doc-11', 'rc', bike)], photos: [row('doc-12', 'vehicle_photo', { ...bike, side: 'front', status: 'under_review', reviewer: 'Team Reviewer', corrected: true })],
          conflicts: [{ id: 'pc1', user_id: OTHER, registration: 'AP39GH7890', owner: 'Ravi', claimant: 'Meera', claimant_id: ME, vehicle: 'Maruti Suzuki Swift', status: 'open', created_at: at(-5) }],
          rides: [{ id: 'a1', user_id: OTHER, reference: 'RM-A1', status: 'PUBLISHED', driver: 'Arjun', ...trip, departure_at: at(26), seats_offered: 3, reserved_seats: 1, note: 'The driver or vehicle papers no longer cover this date.' }] }[a.p_queue] ?? [];
      },
      get_ride_admin_list: (a) => adminLists[a.p_kind].filter((r) => !a.p_status || r.status === a.p_status || a.p_status === 'expiring'),
      get_ride_admin_member: { user_id: OTHER, name: 'Ravi Kumar', legal_name: 'Ravi Kumar Sample', date_of_birth: '1994-02-11', city: 'Guntur', state: 'Andhra Pradesh', category: 'working_professional', email: 'ravi@example.com', phone: '9000000002', phone_verified_at: null, status: 'pending', identity: 'pending', suspension_reason: null, created_at: at(-60),
        person: person('Ravi', null, 0, 0, false), reports: 0, student: null, checks: [check('profile'), check('identity'), check('profile_photo', 'pending'), check('phone', 'pending'), check('membership', 'pending'), check('driver_guidelines'), check('driving_licence', 'pending')],
        documents: [{ id: 'doc-9', category: 'identity_age', doc_type: 'aadhaar_masked', status: 'approved', expires_at: null, mime_type: 'image/png', vehicle_id: null, created_at: at(-52) },
          { id: 'doc-10', category: 'driving_licence', side: 'front', number: 'AP3920110012345', classes: ['LMV'], status: 'pending', expires_at: day(400), mime_type: 'image/png', vehicle_id: null, created_at: at(-50) },
          { id: 'doc-11', category: 'rc', status: 'pending', expires_at: day(900), mime_type: 'image/png', vehicle_id: 'veh-9', created_at: at(-50) }, { id: 'doc-12', category: 'vehicle_photo', side: 'front', code: 'YS4821', status: 'under_review', reviewer: 'Team Reviewer', corrected: true, also_used: true, expires_at: null, mime_type: 'image/png', vehicle_id: 'veh-9', created_at: at(-40) }],
        vehicles: [{ id: 'veh-9', vehicle: 'Silver Maruti Suzuki Swift', vehicle_type: 'hatchback', registration: 'AP39GH7890', year: 2021, fuel: 'Petrol', capacity: 5, status: 'pending', is_active: true, reason: null, ready: false, checks: papers({ rc: { status: 'pending' }, photo_front: { status: 'under_review' } }) }],
        requests: [{ id: 'rq2', vehicle_id: null, category: 'additional', side: null, instructions: 'Send the written permission of the vehicle owner.', created_at: at(-10) }],
        history: [{ action: 'REVIEW_DOCUMENT_APPROVED', item: 'identity_age', previous_status: 'under_review', new_status: 'approved', actor: 'Team Reviewer', reason: null, created_at: at(-2) }] },
      get_ride_cleanup: { enabled: false, jobs: [{ name: 'ridemate-clean-geo-hourly', last_at: at(-0.5), last_status: 'succeeded', failed: 0 }, { name: 'ridemate-clean-up-nightly', last_at: at(-12), last_status: 'succeeded', failed: 0 }, { name: 'ridemate-clean-files-nightly', last_at: null, last_status: null, failed: 0 }],
        runs: [{ id: 1, ran_at: at(-12), dry_run: true, by_hand: false, counts: { files: 3, requests: 12, offers: 4, drafts: 1, trip_links: 6, notifications: 40, start_codes: 0, job_logs: 2100 } }] },
      get_ride_admin_overview: { is_super_admin: true, flags: flagsOff, regions: [{ state: 'andhra pradesh', is_enabled: false, motorcycle_enabled: false, scooter_enabled: false, car_enabled: false }], metrics: { members: 214, active_members: 131, published_rides: 18, rides_in_progress: 2, completed_rides: 322, cancelled_rides: 27, bookings: 498, open_requests: 9, bookings_30d: 86, accepted_percent_30d: 91, open_reports: 2 }, phone_pending: [{ user_id: OTHER, display_name: 'Ravi Kumar', phone: '9000000002' }] },
      get_ride_compliance: { items: [
        { key: 'aggregator_position', title: 'Aggregator licence or written opinion', detail: 'Section 93 of the Motor Vehicles Act: the licence of the State, or the written opinion of a lawyer.', needed_for: ['public_rides_enabled', 'payments_enabled'], basis: 'law', evidence: 'The licence of the State, or a signed opinion of an advocate.', steps: 'Ask an advocate for transport law. Then record the reference here.', status: 'open', reference: null, note: null, by: null, updated_at: at(-9) },
        { key: 'grievance_officer', title: 'Grievance officer', detail: 'Name and contact of the person who answers complaints.', needed_for: [], basis: 'duty', evidence: 'Name and contact.', steps: 'Choose a person.', status: 'documented', reference: 'Sample letter 1', note: 'A sample entry for this picture only', by: 'Sample reviewer', updated_at: at(-9) }],
        missing: { public_rides_enabled: ['aggregator_position'], bookings_enabled: [], payments_enabled: ['aggregator_position', 'payment_provider'] } },
      get_ride_account_actions: [{ id: 'act2', action_reference: 'RA-1002', action: 'publishing_restriction', reason: 'Money was taken outside the website.', evidence: 'RS-1002, bank record', created_at: at(-30), ends_at: at(200), lifted_at: null, lift_reason: null, active: true, member: 'Arjun R', by: 'Sample reviewer', vehicle: null, report_reference: 'RS-1002',
        appeals: [{ id: 'ap1', status: 'OPEN', details: 'It was only the toll that we shared.', decision_note: null }] }],
      get_ride_policy_acceptances: [{ id: 1, context: 'join', policy_version: '2026-12-31-draft-4', accepted_at: at(-300), reference: null }],
      get_ride_admin_insurance: [{ vehicle_id: 'veh-1', document: 'reviewed', cover: 'not_confirmed', passengers: null, document_id: 'doc-7' }],
      get_ride_fraud_claims: [{ id: 'cl1', claim_reference: 'RF-1001', status: 'SUBMITTED', claimant: 'Meera S', reported: 'Arjun R', statement: 'I paid 900 rupees through a link and got nothing back.', police_reference: 'Sample 1930/77', report_reference: 'RS-1002', booking_reference: 'RB-D3', claimed_paise: 90000,
        verified_paise: null, recovered_paise: null, remaining_paise: 0, maximum_paise: 0, approved_paise: null, payment_reference: null, payment: null, decision_reason: null, reason_code: null, evidence: [{ id: 'ev1', mime_type: 'application/pdf' }], history: [], created_at: at(-10) }],
      get_ride_admin_reports: [{ id: 'sr1', report_reference: 'RS-1002', category: 'sos', details: 'The driver took a different road and did not stop.', status: 'OPEN', resolution_note: null, created_at: at(-1), acknowledge_by: at(23), decide_by: at(167), evidence: [{ id: 'ev2', mime_type: 'image/jpeg' }], reporter: 'Meera S', reporter_id: ME, reported: 'Arjun R', reported_id: OTHER, booking_reference: 'RB-D3' }, { id: 'sr2', report_reference: 'RS-1001', category: 'no_show', details: 'I was at the pickup point on time.', status: 'IN_REVIEW', resolution_note: null, created_at: at(-20), reporter: 'Priya Sample', reported: null, reported_id: null, booking_reference: null }, { id: 'sr3', report_reference: 'RS-1003', category: 'dispute', details: 'I waited at the gate for 15 minutes.', status: 'OPEN', resolution_note: null, created_at: at(-3), reporter: 'Priya Sample', reported: 'Arjun R', reported_id: OTHER, booking_reference: 'RB-B4', booking_status: 'NO_SHOW' }],
      get_ride_admin_reviews: [reviewed(), reviewed({ id: 'rv2', rating: 2, comment: 'Arrived 20 minutes late.', booking_reference: 'RB-B4' })],
      get_ride_accounts: { payments: 1, collected: 27200, refunded: 0, drivers_paid: 0, drivers_due: 22500, undecided: 0, percent_fee: 4500, fixed_fee: 200, tax: 0, gateway: 642, gateway_unknown: 0, fraud_assistance: 0, net: 4058 },
      preview_ride_fare: { basis: 'fuel', energy: 'petrol', distance_meters: 135000, mileage: 15, price_paise: 10000, price_at: at(-20), cost_paise: 90000, occupants: 1, seats: 3, average_paise: 22500, min_paise: 19200, max_paise: 25800, fee_percent: 20, transaction_paise: 200, tax_percent: 0, timing: 'after' },
      get_my_ride_payments: (a) => (a.p_role === 'driver' ? DRIVER_SHARES : [{ booking_id: 'b1', booking_reference: 'RB-1042', ride_reference: 'RM-2042', status: 'COMPLETED', departure_at: at(-30), completed_at: at(-26), from: 'Vijayawada', to: 'Hyderabad', seats: 1, state: 'unpaid', test: false, enabled: true, disputed: false, share_paise: 22500, driver: 'Arjun', passenger: 'Anita', platform_fee_paise: 4500, transaction_fee_paise: 200, tax_paise: 0, amount_paise: 27200, refunded_paise: 0 }]),
      get_control_numbers: controlNumbers,
      get_ride_settlements: (a) => { const rows = settlements.filter((r) => (!a.p_state ? ['payout_due', 'refund_due', 'on_hold'].includes(r.state) : a.p_state === 'all' || r.state === a.p_state) && (!a.p_search || JSON.stringify(r).toLowerCase().includes(a.p_search.toLowerCase()))); return { super: true, count: rows.length, rows, totals: { paid: 86600, fees: 14400, refunded: 27200, to_send: 22500, sent: 22500 } }; },
      export_ride_settlements: () => settlements,
      get_ride_payment_testers: [{ user_id: 't1', name: 'Sample driver', email: 'driver@example.com' }], can_ask_ride_contribution: false, get_geo_usage: { limit: 2700, paused: false, months: [['autocomplete', 71214], ['reverse', 1906], ['route', 742]].map(([op, calls]) => ({ month: day(0).slice(0, 7), op, calls })), types: [['autocomplete', 71214], ['reverse', 1906], ['route', 742]].map(([op, calls]) => ({ op, calls, free: 100000 })), resets_at: at(24 * 9), days: [0, 1, 2].map((n) => ({ day: day(-n), credits: [412, 1210, 980][n], cache_hits: [230, 700, 512][n], limited: n, quota_refused: 0, errors: n })) },
    },
  };
}
const DRIVER_SHARES = [[1, -30, 'payout_due', 1], [2, -54, 'payout_done', 2], [3, -56, 'payout_done', 1], [4, -220, 'payout_done', 2], [5, -400, 'payout_done', 1], [6, -8, 'unpaid', 1]].map(([n, h, state, seats]) => ({ booking_id: `s${n}`, booking_reference: `RB-11${n}`, ride_reference: `RM-21${n}`, status: 'COMPLETED', departure_at: at(h), completed_at: at(h + 3), from: 'Vijayawada', to: 'Hyderabad', seats, state, test: false, enabled: true, disputed: false,
  share_paise: 22500 * seats, passenger: 'Anita', payout_paise: state === 'payout_done' ? 22500 * seats : null, payout_at: state === 'payout_done' ? at(h + 30) : null, payout_utr: state === 'payout_done' ? `41234567890${n}` : null }));
// Made-up numbers for the overview of the administration, and made-up settlements.
const service = (name, o) => ({ service: name, requests: 0, confirmed: 0, cancelled: 0, payments: 0, gross: 0, refunded: 0, supplier: 0, guessed: 0, fee: 0, tax: 0, gateway: 0, gateway_unknown: 0, coupon: 0, net: 0, ...o });
const controlNumbers = (a) => ({
  services: [service('Train', { requests: 46, confirmed: 31, cancelled: 4, payments: 33, gross: 6842000, refunded: 312000, supplier: 6105000, guessed: 2, fee: 425000, gateway_unknown: 33, coupon: 90000, net: 425000 }),
    service('Flight', { requests: 12, confirmed: 7, cancelled: 1, payments: 8, gross: 4960000, refunded: 0, supplier: 4745000, fee: 215000, gateway_unknown: 8, coupon: 50000, net: 215000 }), service('Bus', {}),
    service('RideMate', { requests: 86, confirmed: 71, cancelled: 6, payments: 41, gross: 1115200, refunded: 27200, supplier: 900000, fee: 188000, tax: 0, gateway: 26300, gateway_unknown: 1, coupon: 9000, net: 161700 })],
  days: Array.from({ length: 30 }, (_, n) => ({ day: day(n - 29), gross: [0, 215000, 540000, 388000, 126000, 742000, 465000][n % 7] + (n % 4) * 31000, payments: 1 + (n % 4) })).filter((d) => d.gross > 0 && d.day >= a.p_from && d.day <= a.p_to),
  now: { new_requests: 3, to_quote: 2, quotes_open: 4, unpaid: 1, to_book: 2, to_book_paise: 512000, refund_cases: 1, refund_cases_paise: 86000, settlements: 2, settlements_paise: 45000, on_hold: 0, ride_refunds: 0, ride_refunds_paise: 0, reports: 1 },
});
const settlement = (n, o) => ({ id: `st${n}`, state: 'payout_due', test: false, disputed: false, booking_id: `d${n}`, booking_reference: `RB-104${n}`, booking_status: 'COMPLETED', status_reason: null, ride_reference: `RM-204${n}`, departure_at: at(-40 - n), passenger: 'Anita Sample', driver: 'Arjun Sample', driver_id: OTHER, driver_phone: '9000000003',
  amount_paise: 27200, share_paise: 22500, fee_paise: 4700, platform_fee_paise: 4500, transaction_fee_paise: 200, tax_paise: 0, discount_paise: 0, gateway_fee_paise: 642, refunded_paise: 0, payable_paise: 22500, gateway_payment_id: `pay_SAMPLE${n}`, method: 'upi', paid_at: at(-30 - n), payout_name: 'Arjun Sample', payout_upi: 'ar•••@okbank',
  payout_utr: null, payout_paise: null, payout_at: null, payout_admin: null, returns: [], ...o });
const settlements = [settlement(2, { discount_paise: 2000, platform_fee_paise: 2500, fee_paise: 2700, amount_paise: 25200 }), settlement(3, { disputed: true, state: 'on_hold', driver: 'Kiran Sample' }),
  settlement(4, { state: 'payout_done', payout_utr: '412345678901', payout_paise: 22500, payout_at: at(-20), payout_admin: 'Sample reviewer', returns: [{ utr: '412345678000', paise: 22500, sent_at: at(-26), reason: 'The bank did not find the UPI ID.' }] }), settlement(5, { state: 'refunded', refunded_paise: 27200, payable_paise: 0, gateway_fee_paise: null })];
export const adminSample = () => ({ ...sample(), role: 'admin', functions: { ridemate_payment: { test: 'missing', live: 'ready' } } });
export const PLACES = { KLU, VJA, GNT, HYD };

// A running ride: the place, the road ahead and the road driven so far. age: seconds since the phone sent the place.
export const ROAD = Array.from({ length: 41 }, (_, i) => [KLU.lat + ((VJA.lat - KLU.lat) * i) / 40 + Math.sin((i / 40) * Math.PI) * 0.008, KLU.lon + ((VJA.lon - KLU.lon) * i) / 40 - Math.sin((i / 40) * Math.PI) * 0.012]);
export function track({ step = 12, age = 2, seq = 40, line = ROAD, version = 1, position = {}, steps = [] } = {}) {
  const time = new Date(Date.now() - age * 1000).toISOString(), [lat, lon] = ROAD[step];
  return { now: new Date().toISOString(), position: { ride_id: 'ride-b1', lat, lon, accuracy_meters: 9, speed_mps: 11, heading: null, still: false, recorded_at: time, updated_at: time, seq, ...position },
    route: line ? { ride_id: 'ride-b1', version, line, steps, distance_meters: 14200, duration_seconds: 1700, reason: version > 1 ? 'deviation' : 'start', calculated_at: time } : null, trail: ROAD.slice(0, step) };
}
const PLAIN_STYLE = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eef' } }] };

const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8//f/fwAJ/gP/dBPqGQAAAABJRU5ErkJggg==', 'base64');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
const place = (p) => ({ placeId: p.name, displayName: p.name, formattedAddress: `${p.name}, ${p.address}`, city: '', state: 'Andhra Pradesh', countryCode: 'in', latitude: p.lat, longitude: p.lon });

// Answers every backend call from `data`. Returns the list of calls, so a test can check what was sent.
export async function useBackend(page, data = sample(), { tiles = 'blank', geoDelay = 0 } = {}) {
  const calls = [];
  // Live updates stay silent until a test sends one with calls.tell(table, row).
  const lines = [];
  await page.routeWebSocket(/realtime/, (ws) => {
    ws.onMessage((text) => {
      const all = JSON.parse(text), old = !Array.isArray(all), m = old ? all : { join_ref: all[0], ref: all[1], topic: all[2], event: all[3], payload: all[4] };
      const say = (event, payload, ref = null) => ws.send(JSON.stringify(old ? { topic: m.topic, event, payload, ref } : [m.join_ref, ref, m.topic, event, payload]));
      if (m.event === 'phx_join') {
        const wanted = (m.payload?.config?.postgres_changes ?? []).map((c, i) => ({ id: lines.length * 10 + i + 1, ...c }));
        lines.push({ say, wanted });
        say('phx_reply', { status: 'ok', response: { postgres_changes: wanted } }, m.ref);
      } else if (m.ref) say('phx_reply', { status: 'ok', response: {} }, m.ref);
    });
  });
  await page.route('**://*.tile.openstreetmap.org/**', (r) => (tiles === 'real' ? r.continue() : r.fulfill({ contentType: 'image/png', body: TILE })));
  await page.route('https://tiles.openfreemap.org/**', (r) => (tiles === 'real' ? r.continue() : r.fulfill({ headers: CORS, json: PLAIN_STYLE })));
  await page.route(`${BACKEND}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ headers: CORS, body: '' });
    const url = new URL(req.url());
    const name = url.pathname.split('/').pop();
    let body = null;
    try { body = req.postDataJSON(); } catch { /* a file upload */ }
    if (req.method() !== 'GET') calls.push({ name, method: req.method(), body });
    const send = (json, status = 200) => route.fulfill({ headers: CORS, status, json });
    if (url.pathname.includes('/auth/v1/')) return name === 'user' ? send(USER) : send({});
    if (name === 'ridemate_geo') {
      if (geoDelay) await new Promise((r) => { setTimeout(r, geoDelay); });
      if (data.geoError) return send({ error: data.geoError }, 429);
      if (body.op === 'autocomplete') return send({ results: Object.values(PLACES).filter((p) => (p.name + p.address).toLowerCase().includes(body.text.toLowerCase())).map(place) });
      if (body.op === 'reverse') return send({ results: [place(KLU)] });
      if (body.op === 'live_route') return send(data.liveRoute ?? { error: 'Routes are not available now' }, data.liveRoute ? 200 : 503);
      const [a, b] = [body.waypoints[0], body.waypoints.at(-1)];
      const line = Array.from({ length: 9 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 8 + Math.sin((i / 8) * Math.PI) * 0.008, a[1] + ((b[1] - a[1]) * i) / 8 - Math.sin((i / 8) * Math.PI) * 0.012]);
      return send({ route: { distanceMeters: 14200, durationSeconds: 1700, coordinates: line }, ...(data.otherRoads ? { others: [{ distanceMeters: 16900, durationSeconds: 1620, coordinates: line.map(([x, y], i) => [x - Math.sin((i / 8) * Math.PI) * 0.02, y]) }] } : {}) });
    }
    if (url.pathname.includes('/rpc/')) {
      const v = data.rpc[name];
      const value = typeof v === 'function' ? v(body ?? {}) : v;
      if (value?.fail) return send({ message: value.fail, code: 'P0001' }, 400);
      return send(value === undefined ? null : value);
    }
    if (name === 'ridemate_private') return send({ show_upi: { upi: 'dev.kumar@okbank', ref: 'mark-1' }, share_upi: { upi: 'dev.kumar@okbank', name: 'Dev Kumar', paise: 15000, reference: 'RB-B4', test: false } }[body.action] ?? { success: true });
    if (name === 'get_ridemate_doc_signed_url') return send({ signed_url: `data:image/png;base64,${TILE.toString('base64')}` });
    if (url.pathname.includes('/functions/')) return send(data.functions?.[name] ?? { ok: true });
    const tables = { user_roles: [{ role: data.role }], ride_feature_flags: [data.flags], ...data.tables };
    const id = url.searchParams.get('id')?.match(/^eq\.(.+)/)?.[1];
    const rows = (tables[name] ?? []).filter((r) => !id || !r?.id || String(r.id) === id);
    return (req.headers().accept || '').includes('pgrst.object') ? send(rows[0] ?? null) : send(rows);
  });
  const typeOf = (v) => (typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'float8' : v && typeof v === 'object' ? 'jsonb' : 'text');
  calls.tell = (table, record, type = 'UPDATE') => lines.forEach(({ say, wanted }) => wanted.filter((w) => w.table === table).forEach((w) => say('postgres_changes', { ids: [w.id], data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns: Object.entries(record).map(([name, v]) => ({ name, type: typeOf(v) })), record: type === 'DELETE' ? undefined : record, old_record: type === 'DELETE' ? record : {}, errors: null } })));
  return calls;
}

const USER = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'sample@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {}, app_metadata: {} };
export async function signIn(page) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 36000;
  const session = { access_token: `${enc({ alg: 'HS256' })}.${enc({ sub: ME, exp })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: exp, user: USER };
  await page.addInitScript(([key, value]) => {
    localStorage.setItem(key, value);
    localStorage.setItem('yatrasetu_last_activity_at', String(Date.now()));
  }, [`sb-${ref}-auth-token`, JSON.stringify(session)]);
}
