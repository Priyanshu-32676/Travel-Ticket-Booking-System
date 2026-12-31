// The database refuses an acceptance of any other version (ride_feature_flags.policy_version).
// Change a policy: change this version, the fingerprint test tells you, and add a migration that sets the same version.
export const POLICY_VERSION = '2026-12-31-draft-4';
export const POLICY_DATE = '31 December 2026';

// What a member confirms at each step. private.ride_declarations() asks for the same points.
export const DECLARATIONS = {
  join: ['terms', 'privacy', 'limited_service'],
  driver: ['driver_agreement', 'own_journey', 'insurance_duty'],
  vehicle: ['private_vehicle', 'insurance_duty'],
  publish: ['planned_journey', 'cost_share_only'],
  booking: ['passenger_agreement', 'limited_service', 'check_vehicle'],
  payment: ['payment_rules'],
  complaint: ['true_statement'],
};
