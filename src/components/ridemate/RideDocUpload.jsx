import { useState } from 'react';
import { UploadCloud, FileText, X } from 'lucide-react';
import { uploadRideDocument, validateRideDocumentFile } from '../../services/rideDocumentService';

export default function RideDocUpload({ docCategory, label, vehicleId = null, requireExpiry = false, onUploaded }) {
  const [file, setFile] = useState(null);
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  function handleSelect(selected) {
    setError('');
    if (!selected) return;
    const err = validateRideDocumentFile(selected, docCategory);
    if (err) {
      setError(err);
      setFile(null);
      return;
    }
    setFile(selected);
  }

  async function handleUpload() {
    if (!file) return;
    if (requireExpiry && !expiresAt) {
      setError('Please enter the document expiry date.');
      return;
    }
    setUploading(true);
    setError('');
    const { data, error: upErr } = await uploadRideDocument({
      docCategory,
      file,
      vehicleId,
      expiresAt: expiresAt || null,
    });
    setUploading(false);
    if (upErr) {
      setError(upErr);
      return;
    }
    setFile(null);
    setExpiresAt('');
    onUploaded?.(data);
  }

  if (import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === "true") return <p className="text-sm text-slate-600">{label} uploads are paused until reviewers are available.</p>;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900">{label}</span>
        <span className="text-xs text-slate-500">Max 5 MB (PDF, JPG, PNG, WEBP)</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Privacy notice: Upload only necessary evidence; documents are stored privately and never shared publicly.
      </p>

      <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-4 hover:border-brand-700">
        <UploadCloud className="h-6 w-6 text-slate-500" aria-hidden="true" />
        <span className="mt-1 text-xs font-medium text-slate-700">Click to browse or capture photo</span>
        <input
          type="file"
          accept={docCategory === 'vehicle_photo' ? 'image/jpeg,image/png,image/webp' : '.pdf,image/jpeg,image/png,image/webp'}
          className="sr-only"
          onChange={(e) => handleSelect(e.target.files?.[0] ?? null)}
        />
      </label>

      {file ? (
        <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 truncate">
            <FileText className="h-4 w-4 shrink-0 text-brand-800" aria-hidden="true" />
            <span className="truncate font-medium text-slate-900">{file.name}</span>
            <span className="text-slate-500">({(file.size / 1024).toFixed(1)} KB)</span>
          </div>
          <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="text-slate-500 hover:text-red-600">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {requireExpiry ? (
        <div className="mt-3">
          <label className="block text-xs font-medium text-slate-700">Expiry Date</label>
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p> : null}

      <button
        type="button"
        disabled={!file || uploading}
        onClick={handleUpload}
        className="mt-3 w-full rounded-lg bg-brand-800 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
      >
        {uploading ? 'Uploading...' : 'Upload Document'}
      </button>
    </div>
  );
}
