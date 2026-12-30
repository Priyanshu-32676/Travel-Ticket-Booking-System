import { supabase } from '../lib/supabase';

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

export async function getMyRideDocuments() {
  const { data, error } = await supabase.rpc('get_my_ride_documents');
  return { data: data ?? [], error: error?.message ?? null };
}

export async function uploadRideDocument({ docCategory, file, vehicleId = null, expiresAt = null }) {
  const validationError = validateRideDocumentFile(file, docCategory);
  if (validationError) return { data: null, error: validationError };

  const formData = new FormData();
  formData.append('doc_category', docCategory);
  formData.append('file', file);
  if (vehicleId) formData.append('vehicle_id', vehicleId);
  if (expiresAt) formData.append('expires_at', expiresAt);

  const { data, error } = await supabase.functions.invoke('upload_ridemate_document', { body: formData });
  return { data, error: error?.message ?? null };
}

export async function getRideDocSignedUrl(documentId) {
  const { data, error } = await supabase.functions.invoke('get_ridemate_doc_signed_url', {
    body: { document_id: documentId },
  });
  return { data, error: error?.message ?? null };
}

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
