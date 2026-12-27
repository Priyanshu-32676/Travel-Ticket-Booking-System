import { useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, Upload } from 'lucide-react';
import { submitPaymentProof } from '../../services/paymentService';

const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export default function PaymentUploadForm({ bookingId, onSubmitted }) {
  const [utrNumber, setUtrNumber] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  function handleFileChange(e) {
    const selected = e.target.files?.[0] || null;
    setError('');
    if (!selected) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(selected.type)) {
      setError('Upload a JPG, JPEG, PNG, WEBP, or PDF file.');
      setFile(null);
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError('Receipt file size must be 10 MB or smaller.');
      setFile(null);
      return;
    }
    setFile(selected);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    if (!utrNumber.trim()) {
      setError('Enter the UTR or transaction reference number.');
      return;
    }
    if (!file) {
      setError('Select a payment receipt file to upload.');
      return;
    }

    setError('');
    setSubmitting(true);
    setProgress(10);

    const { data, error: submitError } = await submitPaymentProof({
      bookingId,
      utrNumber: utrNumber.trim(),
      file,
      onProgress: (pct) => setProgress(pct),
    });

    setSubmitting(false);

    if (submitError || !data) {
      setProgress(0);
      toast.error(submitError || 'Unable to submit payment right now.');
      return;
    }

    setProgress(100);
    setSubmitted(true);
    toast.success('Payment submitted. Awaiting verification.');
    onSubmitted?.(data);
  }

  if (submitted) {
    return (
      <div
        role="status"
        className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950"
      >
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-4 w-4 text-sky-700" aria-hidden="true" />
          <span>Payment submitted. Awaiting verification.</span>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor="payment-utr" className="field-label">
          UTR / Transaction reference number <span aria-hidden="true">*</span>
        </label>
        <input
          id="payment-utr"
          name="utrNumber"
          type="text"
          required
          value={utrNumber}
          onChange={(e) => {
            setUtrNumber(e.target.value);
            if (error) setError('');
          }}
          placeholder="Enter UTR number"
          className="field-input"
        />
      </div>

      <div>
        <label htmlFor="payment-receipt" className="field-label">
          Payment receipt (JPG, JPEG, PNG, WEBP, or PDF, up to 10 MB){' '}
          <span aria-hidden="true">*</span>
        </label>
        <input
          id="payment-receipt"
          name="receipt"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.pdf"
          required
          onChange={handleFileChange}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
        />
        {file ? (
          <p className="mt-1 text-xs text-slate-500">Selected: {file.name}</p>
        ) : null}
      </div>

      {submitting ? (
        <div className="space-y-1">
          <progress
            value={progress}
            max={100}
            aria-label="Receipt upload progress"
            className="h-2 w-full overflow-hidden rounded"
          />
          <p className="text-xs text-slate-600">Uploading... {progress}%</p>
        </div>
      ) : null}

      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={submitting} className="btn-primary">
        <Upload className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? 'Submitting payment...' : 'Submit payment proof'}</span>
      </button>
    </form>
  );
}
