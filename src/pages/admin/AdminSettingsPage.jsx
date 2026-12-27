import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminAgencySettings,
  saveAdminAgencySettings,
} from '../../services/adminService';

const INITIAL_SETTINGS = {
  agencyName: '',
  phone: '',
  email: '',
  address: '',
  logoPath: '',
  paymentQrPath: '',
  upiId: '',
  currency: 'INR',
};

export default function AdminSettingsPage() {
  useDocumentTitle('Agency settings');

  const [form, setForm] = useState(INITIAL_SETTINGS);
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

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.agencyName.trim() || !form.phone.trim() || !form.email.trim()) {
      toast.error('Agency name, phone, and email are required.');
      return;
    }

    setSaving(true);
    const { error: saveError } = await saveAdminAgencySettings(form);
    setSaving(false);

    if (saveError) {
      toast.error(saveError);
      return;
    }

    toast.success('Agency settings saved.');
  }

  if (loading) return <LoadingState label="Loading agency settings..." />;
  if (error) return <ErrorState message={error} onRetry={loadSettings} />;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Agency settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage agency contact details and payment settings.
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
              <label htmlFor="set-logo" className="field-label">
                Logo storage path
              </label>
              <input
                id="set-logo"
                type="text"
                value={form.logoPath}
                onChange={updateField('logoPath')}
                className="field-input"
              />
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
            Payment settings
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="set-upi" className="field-label">
                UPI ID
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
              <label htmlFor="set-qr" className="field-label">
                Payment QR storage path
              </label>
              <input
                id="set-qr"
                type="text"
                value={form.paymentQrPath}
                onChange={updateField('paymentQrPath')}
                className="field-input"
              />
            </div>
          </div>
        </section>

        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </form>
    </div>
  );
}
