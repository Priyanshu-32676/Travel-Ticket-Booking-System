import { supabase } from '../lib/supabase';

export const MAX_DOC_SIZE_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_DOC_MIME_TYPES = ['application/pdf', ...PHOTO_TYPES];
const PHOTO_ONLY = ['vehicle_photo', 'profile_photo'];
const FAILED = 'This did not work. Check your connection and try again.';

export function validateRideDocumentFile(file, category) {
  if (!file) return 'Please select a file.';
  if (file.size <= 0 || file.size > MAX_DOC_SIZE_BYTES) return 'File size must be between 1 byte and 5 MB.';
  if (!(PHOTO_ONLY.includes(category) ? PHOTO_TYPES : ALLOWED_DOC_MIME_TYPES).includes(file.type)) return 'Unsupported file format. Allowed: PDF, JPEG, PNG, WEBP (images only for photos of you or the vehicle).';
  return null;
}

// Phone photos are large and carry the place where they were taken. Drawing the picture again makes it small and removes that.
export async function prepareRideDocument(file, category) {
  if (!PHOTO_TYPES.includes(file?.type) || typeof createImageBitmap !== 'function') return { file, error: validateRideDocumentFile(file, category) };
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const long = Math.max(image.width, image.height);
    if (long < 500) return { file: null, error: 'This picture is too small to read. Take a new photo.' };
    const scale = Math.min(1, 2200 / long);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.85); });
    if (!blob) throw new Error('empty');
    const small = new File([blob], `${file.name.replace(/\.\w+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
    return { file: small, error: validateRideDocumentFile(small, category) };
  } catch {
    return { file: null, error: 'This picture could not be opened. Choose another one.' };
  }
}

// The function explains a refusal in its answer; without this the member would only read "non-2xx status code".
export async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return { data, error: null };
  const answer = await error.context?.json?.().catch(() => null);
  return { data: null, error: answer?.error || FAILED };
}
export const getRideDocSignedUrl = (documentId) => callFunction('get_ridemate_doc_signed_url', { document_id: documentId });

// details: doc_category and whatever belongs to it (vehicle_id, side, doc_type, masked, doc_number, licence_classes, expires_at).
export async function uploadRideDocument(details, file, onProgress) {
  const wrong = validateRideDocumentFile(file, details.doc_category);
  if (wrong) return { data: null, error: wrong };
  const form = new FormData();
  for (const [key, value] of Object.entries(details)) if (value !== null && value !== undefined && value !== '') form.append(key, String(value));
  form.append('file', file);
  const { data: { session } = {} } = await supabase.auth.getSession();
  if (!session) return { data: null, error: 'Please sign in again.' };
  return new Promise((resolve) => { // fetch cannot tell how much was sent, this can
    const call = new XMLHttpRequest();
    call.open('POST', `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/upload_ridemate_document`);
    call.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    call.setRequestHeader('apikey', import.meta.env.VITE_SUPABASE_ANON_KEY);
    call.timeout = 120000;
    call.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((100 * e.loaded) / e.total)); };
    call.onload = () => {
      let answer = null;
      try { answer = JSON.parse(call.responseText); } catch { /* not our function */ }
      resolve(call.status < 300 ? { data: answer, error: null } : { data: null, error: answer?.error || FAILED });
    };
    call.onerror = () => resolve({ data: null, error: FAILED });
    call.ontimeout = () => resolve({ data: null, error: 'The connection is too slow. Move to a better place and try again.' });
    call.send(form);
  });
}

const DOC_CATEGORY_LABELS = {
  identity_age: 'Identity & Age Proof', profile_photo: 'Photo of the Member', college_id: 'College ID', driving_licence: 'Driving Licence', rc: 'Registration Certificate (RC)',
  insurance: 'Vehicle Insurance', pollution: 'Pollution Certificate (PUC)', vehicle_photo: 'Vehicle Photograph', additional: 'Extra Document',
};
const SIDES = { front: 'front', back: 'back', rear: 'rear', side: 'side', interior: 'inside', extra: 'extra' };
export function formatDocCategory(category, side) {
  return `${DOC_CATEGORY_LABELS[category] || String(category || 'Document').replace(/_/g, ' ')}${side && !(category === 'driving_licence' && side === 'front') ? `, ${SIDES[side] ?? side}` : ''}`;
}
export const ID_TYPES = { aadhaar_masked: 'Masked Aadhaar', voter_id: 'Voter ID', passport: 'Passport', driving_licence: 'Driving licence', other_government: 'Other government ID' };
export const LICENCE_CLASSES = { MCWOG: 'Two-wheeler without gear (MCWOG)', MCWG: 'Motorcycle with gear (MCWG)', LMV: 'Car (LMV)' };
