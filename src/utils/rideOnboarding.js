import { BRAND } from '../config/brand';

// Turns the server's list of checks (get_my_ride_verification) into steps a member can read.
// The server decides what is approved; nothing here is a rule.
const P = '/customer/ridemate';

// category and side: what the upload function calls it. photo: only pictures, no PDF.
export const ITEMS = {
  profile: { label: 'Personal details', need: 'Your full name, date of birth and city.' },
  identity: { label: 'Identity and age proof', category: 'identity_age', need: 'One government ID with your name, photo and date of birth.' },
  profile_photo: { label: 'Photo of you', category: 'profile_photo', photo: true, need: 'A clear photo of your face.' },
  phone: { label: 'Phone number', need: `Add your phone number to your ${BRAND} profile.` },
  membership: { label: 'Membership', need: 'We approve it when everything above is approved.' },
  student_details: { label: 'College details', need: 'Your college, roll number and course.' },
  college_id: { label: 'College ID', category: 'college_id', need: 'The front of your current college ID card.' },
  driver_guidelines: { label: 'Driver safety rules', need: 'Read and accept them once.' },
  driving_licence: { label: 'Driving licence', category: 'driving_licence', side: 'front', need: 'Your licence with its number and end date.' },
  details: { label: 'Vehicle details', need: 'Year, colour, seats and number plate.' },
  rc: { label: 'Registration certificate (RC)', category: 'rc', need: 'The RC of this vehicle.' },
  insurance: { label: 'Insurance', category: 'insurance', need: 'The current policy with its end date.' },
  pollution: { label: 'Pollution certificate (PUC)', category: 'pollution', need: 'The current certificate with its end date.' },
  photo_front: { label: 'Front photo', category: 'vehicle_photo', side: 'front', photo: true, need: 'The whole front with the number plate.' },
  photo_rear: { label: 'Rear photo', category: 'vehicle_photo', side: 'rear', photo: true, need: 'The whole back with the number plate.' },
  photo_side: { label: 'Side photo', category: 'vehicle_photo', side: 'side', photo: true, need: 'One full side of the vehicle.' },
  additional: { label: 'Extra document', category: 'additional', need: 'What our team asked for.' },
};
export const CHECK_STATUS = {
  not_submitted: { label: 'Not sent', tone: 'grey' }, pending: { label: 'Sent', tone: 'amber' }, under_review: { label: 'Being checked', tone: 'blue' }, approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Not approved', tone: 'red' }, resubmission_required: { label: 'Send again', tone: 'red' }, expired: { label: 'Expired', tone: 'red' }, suspended: { label: 'Suspended', tone: 'red' },
};
const STATE = { approved: 'done', pending: 'waiting', under_review: 'waiting', not_submitted: 'todo' };
export const needsMember = (status) => !['approved', 'pending', 'under_review'].includes(status);

const endOf = (date) => new Date(`${date}T23:59:59+05:30`);
export const daysLeft = (date) => Math.ceil((endOf(date) - Date.now()) / 86400000) - 1;
const showDate = (date) => endOf(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// One sentence under each item.
export function checkText(c) {
  if (c.renewal) return `Approved${c.expires_at ? ` until ${showDate(c.expires_at)}` : ''}. Your new copy is with our team.`;
  if (c.status === 'approved' && c.expires_at) { const n = daysLeft(c.expires_at); return n <= 30 ? `Ends in ${n} day${n === 1 ? '' : 's'}. Send the new one before then.` : `Valid until ${showDate(c.expires_at)}`; }
  if (c.status === 'approved') return { phone: 'Confirmed', membership: 'Active' }[c.item] ?? 'Approved';
  if (c.status === 'expired') return `Ended on ${showDate(c.expires_at)}. Send the current one.`;
  if (['rejected', 'resubmission_required', 'suspended'].includes(c.status)) return c.reason ? `${CHECK_STATUS[c.status].label}: ${c.reason}` : { membership: 'Not approved yet. Send a corrected document and we look again.' }[c.item] ?? 'Please send a new copy.';
  if (c.item === 'phone' && c.status === 'pending') return `We call the number in your ${BRAND} profile.`;
  if (c.item === 'membership') return ITEMS.membership.need;
  if (c.status === 'under_review') return 'A person from our team is checking it now.';
  if (c.status === 'pending') return 'Received. Our team will check it.';
  return ITEMS[c.item]?.need ?? '';
}
function step(c, to) {
  const page = { phone: '/customer/profile', profile: `${P}/verification`, student_details: `${P}/verification` }[c.item] ?? to ?? `${P}/verification#${ITEMS[c.item]?.category ?? c.item}`;
  return { id: c.item, label: ITEMS[c.item]?.label ?? c.item, state: STATE[c.status] ?? 'problem', text: checkText(c), to: c.item === 'membership' ? null : page, action: c.item === 'phone' ? 'Check number' : 'Open' };
}
const ORDER = Object.keys(ITEMS);
const required = (list) => (list ?? []).filter((c) => c.required).sort((a, b) => ORDER.indexOf(a.item) - ORDER.indexOf(b.item));

export const memberSteps = (v) => required(v.member).map((c) => step(c));
export const vehicleSteps = (vehicle) => required(vehicle.checks).map((c) => step(c, `${P}/vehicles#v${vehicle.id}`));
export function driverSteps(v) {
  const cars = v.vehicles ?? [];
  const lists = cars.map(vehicleSteps);
  const best = lists.find((l) => l.every((s) => s.state === 'done'));
  const vehicle = !cars.length ? { state: 'todo', text: 'Add your vehicle, its papers and three photos.', to: `${P}/vehicles/new`, action: 'Add vehicle' }
    : best ? { state: 'done', text: `${cars[lists.indexOf(best)].manufacturer} ${cars[lists.indexOf(best)].model}` }
      : lists.some((l) => l.every((s) => ['done', 'waiting'].includes(s.state))) ? { state: 'waiting', text: 'Our team is checking your vehicle.' } : { state: 'problem', text: 'Your vehicle needs something from you.', to: `${P}/vehicles`, action: 'Open vehicles' };
  return [...memberSteps(v), ...required(v.driver).map((c) => step(c)), { id: 'vehicle', label: 'Vehicle', ...vehicle }];
}

// Approved papers that end within 30 days, or have ended, and have no new copy on the way.
export function expiryWarnings(v) {
  const all = [...['member', 'student_checks', 'driver'].flatMap((k) => (v[k] ?? []).map((c) => ({ ...c, vehicle: null }))), ...(v.vehicles ?? []).flatMap((x) => x.checks.map((c) => ({ ...c, vehicle: x })))];
  return all.filter((c) => c.expires_at && !c.renewal && (c.status === 'expired' || (c.status === 'approved' && daysLeft(c.expires_at) <= 30)))
    .map((c) => ({ ...c, daysLeft: daysLeft(c.expires_at), to: c.vehicle ? `${P}/vehicles#v${c.vehicle.id}` : `${P}/verification#${ITEMS[c.item].category}` }));
}
export const progress = (steps) => steps.filter((s) => s.state === 'done').length;
