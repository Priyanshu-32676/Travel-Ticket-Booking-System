import { supabase } from '../lib/supabase';
import { rideRpc } from './rideRpc';

export const MAX_DOC_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_DOC_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export function validateRideDocumentFile(file, category) {
  if (!file) return 'Please select a file.';
  if (file.size <= 0 || file.size > MAX_DOC_SIZE_BYTES) return 'File size must be between 1 byte and 5 MB.';
  const allowed = category === 'vehicle_photo'
    ? ['image/jpeg', 'image/png', 'image/webp']
    : ALLOWED_DOC_MIME_TYPES;
  if (!allowed.includes(file.type)) return 'Unsupported file format. Allowed: PDF, JPEG, PNG, WEBP (images only for vehicle photos).';
  return null;
}

// The function explains a refusal in its answer; without this the member would only read "non-2xx status code".
async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return { data, error: null };
  const answer = await error.context?.json?.().catch(() => null);
  return { data: null, error: answer?.error || 'This did not work. Check your connection and try again.' };
}

export async function getMyRideDocuments() {
  const { data, error } = await rideRpc('get_my_ride_documents');
  return { data: data ?? [], error };
}

export async function uploadRideDocument({ docCategory, file, vehicleId = null, expiresAt = null }) {
  const validationError = validateRideDocumentFile(file, docCategory);
  if (validationError) return { data: null, error: validationError };

  const formData = new FormData();
  formData.append('doc_category', docCategory);
  formData.append('file', file);
  if (vehicleId) formData.append('vehicle_id', vehicleId);
  if (expiresAt) formData.append('expires_at', expiresAt);

  return callFunction('upload_ridemate_document', formData);
}

export const getRideDocSignedUrl = (documentId) => callFunction('get_ridemate_doc_signed_url', { document_id: documentId });

const DOC_CATEGORY_LABELS = {
  identity_age: 'Identity & Age Proof',
  college_id: 'College ID',
  driving_licence: 'Driving Licence',
  rc: 'Registration Certificate (RC)',
  insurance: 'Vehicle Insurance',
  pollution: 'Pollution Certificate (PUC)',
  vehicle_photo: 'Vehicle Photograph',
};

export function formatDocCategory(category) {
  return DOC_CATEGORY_LABELS[category] || String(category || 'Document').replace(/_/g, ' ');
}

// The newest upload of one kind (for one vehicle when vehicleId is given) decides what is still needed.
// 'expired' and 'expiring' are worked out from the date, so a warning never waits for the nightly job.
export function documentState(documents, category, vehicleId = null) {
  const doc = documents.filter((d) => d.doc_category === category && (d.vehicle_id ?? null) === vehicleId && d.status !== 'replaced')
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] ?? null;
  if (!doc) return { state: 'missing', doc: null };
  const daysLeft = doc.expires_at ? Math.ceil((new Date(`${doc.expires_at}T23:59:59+05:30`) - Date.now()) / 86400000) - 1 : null;
  if (doc.status === 'approved' && daysLeft != null && daysLeft < 0) return { state: 'expired', doc, daysLeft };
  if (doc.status === 'approved' && daysLeft != null && daysLeft <= 30) return { state: 'expiring', doc, daysLeft };
  return { state: doc.status, doc, daysLeft };
}
// A renewal that is still in review does not cancel the approved copy the member already has.
export const hasValidDocument = (documents, category, vehicleId = null) => documents.some((d) => d.doc_category === category && (d.vehicle_id ?? null) === vehicleId
  && d.status === 'approved' && (!d.expires_at || new Date(`${d.expires_at}T23:59:59+05:30`) > Date.now()));
export const DOCUMENT_STATE = {
  missing: { label: 'Not uploaded', tone: 'grey' }, pending: { label: 'In review', tone: 'amber' }, approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Needs a new copy', tone: 'red' }, expired: { label: 'Expired', tone: 'red' }, expiring: { label: 'Expires soon', tone: 'amber' },
};
export const VEHICLE_DOCUMENTS = [
  { category: 'rc', expiry: false }, { category: 'insurance', expiry: true }, { category: 'pollution', expiry: true, optional: true }, { category: 'vehicle_photo', expiry: false, optional: true },
];
