import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import AdminPolicyManager from '../../components/admin/AdminPolicyManager';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminAgencySettings,
  saveAdminAgencySettings,
  uploadAgencyAsset,
} from '../../services/adminService';

const INITIAL_SETTINGS = {
  agencyName: '',
  phone: '',
  email: '',
  address: '',
  logoPath: '',
  upiId: '',
  currency: 'INR',
  tatkalCustomerCutOffLabel: '',
  tatkalMaxPassengers: 4,
};

const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

export default function AdminSettingsPage() {
  useDocumentTitle('Agency settings');

  const [form, setForm] = useState(INITIAL_SETTINGS);
  const [logoFile, setLogoFile] = useState(null);
  const [logoError, setLogoError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadSettings() {
    setLoading(true);
    setError('');
    const result = await getAdminAgencySettings();
    if (result.error) {
      setError(result.error);
    } else if (result.data) {
      setForm({ ...INITIAL_SETTINGS, ...result.data });
    }
    setLoading(false);
  }

  useEffect(() => {
    loadSettings();
  }, []);

  function updateField(field) {
    return (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));
  }

  function handleLogoChange(e) {
    const selected = e.target.files?.[0] || null;
    setLogoError('');
    if (!selected) {
      setLogoFile(null);
      return;
    }
    if (!ALLOWED_LOGO_TYPES.includes(selected.type)) {
      setLogoError('Upload a JPG, PNG, or WEBP image.');
      setLogoFile(null);
      return;
    }
    if (selected.size > MAX_LOGO_BYTES) {
      setLogoError('Logo image size must be 5 MB or smaller.');
      setLogoFile(null);
      return;
    }
    setLogoFile(selected);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.agencyName.trim() || !form.phone.trim() || !form.email.trim()) {
      toast.error('Agency name, phone, and email are required.');
      return;
    }

    setSaving(true);
    const { error: saveError } = await saveAdminAgencySettings(form);
    if (saveError) {
      setSaving(false);
      toast.error(saveError);
      return;
    }

    if (logoFile) {
      const { error: uploadErr } = await uploadAgencyAsset('logo', logoFile);
      if (uploadErr) {
        setSaving(false);
        toast.error(uploadErr);
        return;
      }
      setLogoFile(null);
    }

    setSaving(false);
    toast.success('Agency settings saved.');
    loadSettings();
  }

  if (loading) return <LoadingState label="Loading agency settings..." />;
  if (error) return <ErrorState message={error} onRetry={loadSettings} />;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Agency settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage agency contact details, logo, payment defaults, and Tatkal settings.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="card-surface space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Business details
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-name" className="field-label">
                Agency name <span aria-hidden="true">*</span>
              </label>
              <input
                id="set-name"
                type="text"
                required
                value={form.agencyName}
                onChange={updateField('agencyName')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="field-label">
                Phone <span aria-hidden="true">*</span>
              </label>
              <input
                id="set-phone"
                type="tel"
                required
                value={form.phone}
                onChange={updateField('phone')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-email" className="field-label">
                Email <span aria-hidden="true">*</span>
              </label>
              <input
                id="set-email"
                type="email"
                required
                value={form.email}
                onChange={updateField('email')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-logo-file" className="field-label">
                Agency logo (JPG, PNG, or WEBP, up to 5 MB)
              </label>
              <input
                id="set-logo-file"
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                onChange={handleLogoChange}
                className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
              />
              {form.logoPath && !logoFile ? (
                <p className="mt-1 text-xs text-emerald-700">
                  Logo is uploaded. Select a new file to replace it.
                </p>
              ) : null}
              {logoError ? (
                <p className="field-error" role="alert">
                  {logoError}
                </p>
              ) : null}
            </div>
          </div>
          <div>
            <label htmlFor="set-address" className="field-label">
              Address
            </label>
            <textarea
              id="set-address"
              rows={2}
              value={form.address}
              onChange={updateField('address')}
              className="field-input"
            />
          </div>
        </section>

        <section className="card-surface space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Payment &amp; Tatkal settings
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-upi" className="field-label">
                Default UPI ID
              </label>
              <input
                id="set-upi"
                type="text"
                value={form.upiId}
                onChange={updateField('upiId')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-currency" className="field-label">
                Currency
              </label>
              <input
                id="set-currency"
                type="text"
                value={form.currency}
                onChange={updateField('currency')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-tatkal-cutoff" className="field-label">
                Tatkal customer cut-off label
              </label>
              <input
                id="set-tatkal-cutoff"
                type="text"
                value={form.tatkalCustomerCutOffLabel}
                onChange={updateField('tatkalCustomerCutOffLabel')}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="set-tatkal-max" className="field-label">
                Max passengers per Tatkal request
              </label>
              <input
                id="set-tatkal-max"
                type="number"
                min="1"
                max="6"
                value={form.tatkalMaxPassengers}
                onChange={updateField('tatkalMaxPassengers')}
                className="field-input"
              />
            </div>
          </div>
        </section>

        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </form>

      <AdminPolicyManager />
    </div>
  );
}
