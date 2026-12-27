import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { QrCode } from 'lucide-react';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getMyPaymentDetails,
  updateMyPaymentDetails,
  uploadAdminPaymentQr,
} from '../../services/adminService';

const ALLOWED_QR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_QR_BYTES = 5 * 1024 * 1024;

export default function AdminPaymentDetailsPage() {
  useDocumentTitle('My Payment Details');

  const [accountHolderName, setAccountHolderName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [existingQrPath, setExistingQrPath] = useState('');
  const [qrFile, setQrFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');

  async function loadDetails() {
    setLoading(true);
    setLoadError('');
    const { data, error: err } = await getMyPaymentDetails();
    if (err) {
      setLoadError(err);
    } else if (data) {
      setAccountHolderName(data.accountHolderName || '');
      setUpiId(data.upiId || '');
      setExistingQrPath(data.qrPath || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDetails();
  }, []);

  useEffect(() => {
    if (!qrFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(qrFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [qrFile]);

  function handleFileChange(e) {
    const selected = e.target.files?.[0] || null;
    setError('');
    if (!selected) {
      setQrFile(null);
      return;
    }
    if (!ALLOWED_QR_TYPES.includes(selected.type)) {
      setError('Upload a JPG, PNG, or WEBP image.');
      setQrFile(null);
      return;
    }
    if (selected.size > MAX_QR_BYTES) {
      setError('QR image size must be 5 MB or smaller.');
      setQrFile(null);
      return;
    }
    setQrFile(selected);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;

    if (!accountHolderName.trim() || !upiId.trim()) {
      setError('Account holder name and UPI ID are required.');
      return;
    }

    setError('');
    setSaving(true);

    const { error: detailsErr } = await updateMyPaymentDetails({
      accountHolderName,
      upiId,
    });
    if (detailsErr) {
      setSaving(false);
      toast.error(detailsErr);
      return;
    }

    if (qrFile) {
      const { error: qrErr } = await uploadAdminPaymentQr(qrFile);
      if (qrErr) {
        setSaving(false);
        toast.error(qrErr);
        return;
      }
      setQrFile(null);
    }

    setSaving(false);
    toast.success('Payment details saved.');
    loadDetails();
  }

  if (loading) return <LoadingState label="Loading payment details..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={loadDetails} />;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          My Payment Details
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your own UPI ID, account holder name, and payment QR code.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="card-surface space-y-4 p-6">
        <div>
          <label htmlFor="pay-holder-name" className="field-label">
            Account holder name <span aria-hidden="true">*</span>
          </label>
          <input
            id="pay-holder-name"
            type="text"
            required
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            className="field-input"
          />
        </div>

        <div>
          <label htmlFor="pay-upi-id" className="field-label">
            UPI ID <span aria-hidden="true">*</span>
          </label>
          <input
            id="pay-upi-id"
            type="text"
            required
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="name@bank"
            className="field-input"
          />
        </div>

        <div>
          <label htmlFor="pay-qr-file" className="field-label">
            QR code image (JPG, PNG, or WEBP, up to 5 MB)
          </label>
          <input
            id="pay-qr-file"
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            onChange={handleFileChange}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
          {existingQrPath && !qrFile ? (
            <p className="mt-1 text-xs text-emerald-700">
              QR image is saved. Upload a new file to replace it.
            </p>
          ) : null}
        </div>

        {previewUrl ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-xs font-medium text-slate-600">
              QR preview
            </p>
            <img
              src={previewUrl}
              alt="Payment QR preview"
              width={160}
              height={160}
              className="h-40 w-40 rounded border border-slate-200 bg-white object-contain p-1"
            />
          </div>
        ) : !existingQrPath ? (
          <div className="flex items-center gap-2 rounded-md border border-dashed border-slate-300 p-4 text-xs text-slate-500">
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>No QR image selected.</span>
          </div>
        ) : null}

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save payment details'}
        </button>
      </form>
    </div>
  );
}
