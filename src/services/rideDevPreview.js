export function isDevPreviewActive() {
  if (!import.meta.env.DEV) return false;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('preview') === '1';
}

export const DEV_PREVIEW_DATA = {
  profile: {
    id: 'mem-1',
    user_id: 'user-1',
    display_name: 'Priyanshu (Preview)',
    membership_status: 'pending',
    identity_verification_status: 'pending',
  },
  eligibility: {
    passenger_eligible: false,
    college_verified: true,
    membership_status: 'pending',
  },
  documents: [
    { id: 'doc-1', doc_category: 'identity_age', file_name: 'id_front.png', status: 'pending', created_at: '2026-12-28T10:00:00Z', expires_at: null, rejection_reason: null },
    { id: 'doc-2', doc_category: 'driving_licence', file_name: 'dl_sample.pdf', status: 'rejected', created_at: '2026-12-27T09:00:00Z', expires_at: '2029-05-01', rejection_reason: 'Expiry date blurred — please re-upload a clear photo' },
    { id: 'doc-3', doc_category: 'insurance', file_name: 'policy_2026.pdf', status: 'approved', created_at: '2026-12-20T08:00:00Z', expires_at: '2027-01-10', rejection_reason: null },
  ],
  vehicles: [
    {
      id: 'veh-1',
      vehicle_type: 'motorcycle',
      manufacturer: 'Honda',
      model: 'CB350',
      registration_number: 'AP39AB1234',
      vehicle_colour: 'Orange',
      fuel_type: 'Petrol',
      registered_seating_capacity: 2,
      verification_status: 'approved',
      is_active: true,
    },
    {
      id: 'veh-2',
      vehicle_type: 'suv',
      manufacturer: 'Hyundai',
      model: 'Creta',
      registration_number: 'AP39CD5678',
      vehicle_colour: 'White',
      fuel_type: 'Diesel',
      registered_seating_capacity: 5,
      verification_status: 'pending',
      is_active: true,
    },
  ],
};
