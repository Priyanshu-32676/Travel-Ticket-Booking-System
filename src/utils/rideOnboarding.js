import { documentState, hasValidDocument } from '../services/rideDocumentService';

const P = '/customer/ridemate';
// state: 'done' | 'waiting' (for YatraSetu) | 'todo' | 'problem' (the member must fix something)
const LICENCE = 'driving_licence';

function documentStep(id, label, documents, category, vehicleId, need) {
  const { state, doc, daysLeft } = documentState(documents, category, vehicleId);
  if (hasValidDocument(documents, category, vehicleId)) return { id, label, state: 'done', text: state === 'expiring' ? `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Upload the new one before then.` : 'Approved' };
  if (state === 'pending') return { id, label, state: 'waiting', text: 'Our team is checking it.' };
  if (state === 'rejected') return { id, label, state: 'problem', text: doc.rejection_reason ? `Not approved: ${doc.rejection_reason}` : 'Not approved. Upload a new copy.' };
  if (state === 'expired') return { id, label, state: 'problem', text: 'It has expired. Upload the new one.' };
  return { id, label, state: 'todo', text: need };
}

// What a member needs before the first ride, in the order it is checked.
export function memberSteps(profile, documents) {
  const active = profile?.membership_status === 'active';
  return [
    { ...documentStep('identity', 'Identity and age proof', documents, 'identity_age', null, 'Upload one government ID that shows your name, photo and date of birth.'), to: `${P}/verification#identity_age`, action: 'Upload' },
    profile?.phone_verified_at ? { id: 'phone', label: 'Phone number', state: 'done', text: 'Confirmed' }
      : { id: 'phone', label: 'Phone number', state: 'waiting', text: 'We call the number in your YatraSetu profile. There is no SMS code.', to: '/customer/profile', action: 'Check number' },
    active ? { id: 'member', label: 'Membership', state: 'done', text: 'Active' }
      : profile?.membership_status === 'rejected' ? { id: 'member', label: 'Membership', state: 'problem', text: 'Not approved yet. Upload a corrected document and we look again.' }
        : { id: 'member', label: 'Membership', state: 'waiting', text: 'We approve it after your ID and phone are checked.' },
  ];
}

export function driverSteps(profile, documents, vehicles) {
  const cars = vehicles.filter((v) => v.is_active);
  const ready = cars.find((v) => vehicleReady(v, documents));
  const licence = { ...documentStep('licence', 'Driving licence', documents, LICENCE, null, 'Upload your licence with its expiry date.'), to: `${P}/verification#driving_licence`, action: 'Upload' };
  const waiting = cars.some((v) => vehicleSteps(v, documents).every((s) => s.state === 'done' || s.state === 'waiting'));
  const vehicle = !cars.length ? { state: 'todo', text: 'Add your vehicle with its registration certificate and insurance.', to: `${P}/vehicles/new`, action: 'Add vehicle' }
    : ready ? { state: 'done', text: `${ready.manufacturer} ${ready.model}` }
      : waiting ? { state: 'waiting', text: 'Our team is checking your vehicle.' } : { state: 'problem', text: 'Your vehicle needs something from you.', to: `${P}/vehicles`, action: 'Open vehicles' };
  return [...memberSteps(profile, documents), licence, { id: 'vehicle', label: 'Vehicle', ...vehicle }];
}

export function vehicleSteps(vehicle, documents) {
  const check = vehicle.verification_status === 'approved' ? { state: 'done', text: 'Approved' }
    : vehicle.verification_status === 'rejected' ? { state: 'problem', text: vehicle.rejection_reason ? `Not approved: ${vehicle.rejection_reason}` : 'Not approved. Upload a corrected document.' } : { state: 'waiting', text: 'Our team is checking it.' };
  return [
    documentStep('rc', 'Registration certificate (RC)', documents, 'rc', vehicle.id, 'Upload the RC.'),
    documentStep('insurance', 'Insurance', documents, 'insurance', vehicle.id, 'Upload the insurance with its expiry date.'),
    { id: 'check', label: 'Vehicle check', ...check },
  ];
}
export const vehicleReady = (vehicle, documents) => vehicle.is_active && vehicleSteps(vehicle, documents).every((s) => s.state === 'done');

// Approved papers that end within 30 days, or have ended.
export function expiryWarnings(documents, vehicles) {
  const name = (id) => { const v = vehicles.find((x) => x.id === id); return v ? `${v.manufacturer} ${v.model}` : ''; };
  const kinds = [[LICENCE, null], ['identity_age', null], ...vehicles.filter((v) => v.is_active).flatMap((v) => ['rc', 'insurance', 'pollution'].map((c) => [c, v.id]))];
  return kinds.map(([category, vehicleId]) => ({ category, vehicleId, vehicle: name(vehicleId), ...documentState(documents, category, vehicleId) })).filter((x) => x.state === 'expired' || x.state === 'expiring');
}
export const progress = (steps) => steps.filter((s) => s.state === 'done').length;
