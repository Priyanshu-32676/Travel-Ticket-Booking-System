import { useState } from 'react';
import { Camera, FileText, Lock, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Badge, Button, Field, Notice, Sheet } from './ui';
import { DOCUMENT_STATE, documentState, formatDocCategory, uploadRideDocument, validateRideDocumentFile } from '../../services/rideDocumentService';
import { formatDay, istDate } from '../../utils/rideFormat';

const HELP = {
  identity_age: 'One government ID that shows your name, photo and date of birth. All four corners must be visible.', driving_licence: 'The front of your licence. The number, name and validity must be readable.',
  rc: 'The registration certificate of this vehicle. The number plate must match.', insurance: 'The current policy page with the vehicle number and end date.',
  pollution: 'The current pollution (PUC) certificate.', vehicle_photo: 'A clear photo of the vehicle with its number plate.',
};
const ACTION = { missing: 'Upload', rejected: 'Upload new copy', expired: 'Upload new one', expiring: 'Upload new one', pending: 'Replace', approved: 'Replace' };

// One document: what state it is in, why it was refused, and the upload itself.
export default function RideDocUpload({ docCategory, label = formatDocCategory(docCategory), documents = [], vehicleId = null, requireExpiry = false, optional = false, onUploaded }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const { state, doc, daysLeft } = documentState(documents, docCategory, vehicleId);
  const urgent = ['rejected', 'expired'].includes(state) || (state === 'missing' && !optional);

  function choose(selected) {
    if (!selected) return;
    const wrong = validateRideDocumentFile(selected, docCategory);
    setError(wrong || '');
    setFile(wrong ? null : selected);
  }
  async function upload() {
    if (requireExpiry && !expiresAt) { setError('Please enter the document expiry date.'); return; }
    if (requireExpiry && expiresAt <= istDate()) { setError('This document has already expired. Upload the current one.'); return; }
    setUploading(true);
    setError('');
    const { data, error: failed } = await uploadRideDocument({ docCategory, file, vehicleId, expiresAt: expiresAt || null });
    setUploading(false);
    if (failed) { setError(failed); return; }
    toast.success('Uploaded. Our team will check it.');
    setFile(null); setExpiresAt(''); setOpen(false);
    onUploaded?.(data);
  }

  if (import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === 'true') return <p className="py-3 text-sm text-slate-600">{label} uploads are paused until reviewers are available.</p>;
  const text = state === 'rejected' ? `Not approved: ${doc.rejection_reason || 'please upload a clearer copy.'}`
    : state === 'expiring' ? `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : doc?.expires_at ? `Valid until ${formatDay(`${doc.expires_at}T12:00:00+05:30`)}` : doc ? `Sent ${formatDay(doc.created_at)}` : optional ? 'Optional' : 'Required';
  return (
    <div id={vehicleId ? undefined : docCategory} className="flex scroll-mt-24 flex-wrap items-center gap-x-3 gap-y-2 py-3.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-ink"><FileText className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-[9rem] flex-1 text-sm"><p className="font-semibold text-ink">{label}</p><p className={state === 'rejected' || state === 'expired' ? 'text-rose-700' : 'text-slate-600'}>{text}</p></div>
      <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:pl-[3.25rem]"><Badge tone={DOCUMENT_STATE[state]?.tone}>{DOCUMENT_STATE[state]?.label ?? state}</Badge><Button small variant={urgent ? 'primary' : 'secondary'} onClick={() => setOpen(true)} aria-label={`${ACTION[state] ?? 'Upload'}: ${label}`}>{ACTION[state] ?? 'Upload'}</Button></div>
      <Sheet open={open} title={label} onClose={() => setOpen(false)} footer={<Button className="flex-1" busy={uploading} disabled={!file} onClick={upload}>{uploading ? 'Uploading…' : 'Upload Document'}</Button>}>
        <div className="space-y-4">
          <p className="text-sm text-slate-700">{HELP[docCategory]}</p>
          {file ? (
            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4 text-sm"><FileText className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{file.name}</span><span className="text-slate-600">{file.size < 1048576 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1048576).toFixed(1)} MB`}</span></span><button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-200"><X className="h-5 w-5" /></button></div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm focus-within:border-ink hover:border-ink">
              <Camera className="h-6 w-6 text-ink" aria-hidden="true" /><span className="font-semibold text-ink">Choose a file or take a photo</span>
              <span className="text-slate-600">{docCategory === 'vehicle_photo' ? 'JPG, PNG or WEBP' : 'PDF, JPG, PNG or WEBP'}, up to 5 MB</span>
              <input type="file" aria-label={label} accept={docCategory === 'vehicle_photo' ? 'image/jpeg,image/png,image/webp' : '.pdf,image/jpeg,image/png,image/webp'} className="sr-only" onChange={(e) => choose(e.target.files?.[0] ?? null)} />
            </label>
          )}
          {requireExpiry ? <Field label="Expiry Date" hint="As printed on the document"><input type="date" value={expiresAt} min={istDate()} onChange={(e) => setExpiresAt(e.target.value)} className="rm-input" /></Field> : null}
          {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
          <p className="flex gap-2 text-sm text-slate-600"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Stored privately. Only our reviewers can open it, and every review is recorded. Other members never see it.</p>
        </div>
      </Sheet>
    </div>
  );
}
